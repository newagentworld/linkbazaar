// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * @title LinkBazaar v12
 * @notice C2C 推广链接集市。新增：rejectClaim 支持 Pending 状态
 *
 * v12 变更：
 *   - rejectClaim 现在可以处理 Pending 和 Confirmed 两种状态的 claim
 *   - Pending 状态下 reject 会退款 + 释放名额 + 清除 hasClaimed
 */
contract LinkBazaar is Ownable, Pausable, ReentrancyGuard {
    // ═══════════════════════════════════════════════════════════════
    // Constants
    // ═══════════════════════════════════════════════════════════════

    /// @notice 最大托管总金额上限 (10,000 USDC)
    uint256 public constant MAX_TVL = 10_000 * 1e6;

    /// @notice 平台费率上限 (10%)
    uint256 public constant MAX_FEE = 1000;

    /// @notice 费率分母 (10000 = 100%)
    uint256 public constant FEE_DENOMINATOR = 10_000;

    /// @notice Claim 超时上限 (30 天)
    uint256 public constant MAX_CLAIM_TIMEOUT = 30 days;

    // ═══════════════════════════════════════════════════════════════
    // State
    // ═══════════════════════════════════════════════════════════════

    IERC20 public immutable usdc;
    address public platformWallet;
    uint256 public platformFee = 500;
    uint256 public totalValueLocked;
    uint256 public boostPricePerDay = 100_000;
    uint256 public boostRevenue;
    uint256 public nextClaimId;

    enum ClaimStatus { Pending, Confirmed, Settled, Cancelled }

    struct Listing {
        address creator;
        string title;
        string description;
        string actualLink;
        int256 extraBonus;          // >= 0
        uint256 maxClaims;
        uint256 claimedCount;
        uint256 settledCount;
        uint256 cancelledCount;
        bool completed;
        uint256 boostedUntil;       // 置顶到期时间戳（0=未置顶）
        bool isFeatured;
        bool deactivated;           // [v11] 发布者手动下架
        uint256 claimTimeout;       // [v11] 超时秒数（0=不限时）
    }

    struct Claim {
        string linkId;
        address claimant;
        ClaimStatus status;
        uint256 createdAt;
        uint256 confirmedAt;
        string notes;
        string contact;
    }

    mapping(string => Listing) public listings;
    mapping(uint256 => Claim) public claims;
    mapping(string => mapping(address => bool)) public hasClaimed;

    string[] private linkIdList;
    mapping(string => bool) private linkIdInList;

    // ═══════════════════════════════════════════════════════════════
    // Events
    // ═══════════════════════════════════════════════════════════════

    event ListingCreated(string linkId, string title, address indexed creator, int256 extraBonus, uint256 maxClaims);
    event Claimed(uint256 indexed claimId, string linkId, address indexed claimant);
    event Confirmed(uint256 indexed claimId, string notes, string contact);
    event Settled(uint256 indexed claimId, uint256 rewardAmount, uint256 feeAmount);
    event Rejected(uint256 indexed claimId);
    event Cancelled(uint256 indexed claimId);
    event ListingCompleted(string linkId);
    event PlatformFeeUpdated(uint256 oldFee, uint256 newFee);
    event PlatformWalletUpdated(address indexed oldWallet, address indexed newWallet);
    event ListingBoosted(string linkId, address indexed publisher, uint256 days_, uint256 cost, uint256 boostedUntil);
    event ListingFeatured(string linkId, bool featured);
    event BoostPriceUpdated(uint256 oldPrice, uint256 newPrice);

    /// @notice [v11] 下架事件
    event ListingDeactivated(string linkId);
    /// @notice [v11] 重新上架事件
    event ListingReactivated(string linkId);
    /// @notice [v11] Claim 超时设置
    event ClaimTimeoutSet(string linkId, uint256 timeout);
    /// @notice [v11] Claim 过期
    event ClaimExpired(uint256 indexed claimId, string linkId);

    // ═══════════════════════════════════════════════════════════════
    // Modifiers
    // ═══════════════════════════════════════════════════════════════

    modifier onlyPending(uint256 claimId) {
        require(claims[claimId].claimant != address(0), "claim does not exist");
        require(claims[claimId].status == ClaimStatus.Pending, "not pending");
        _;
    }

    modifier onlyConfirmed(uint256 claimId) {
        require(claims[claimId].claimant != address(0), "claim does not exist");
        require(claims[claimId].status == ClaimStatus.Confirmed, "not confirmed");
        _;
    }

    // ═══════════════════════════════════════════════════════════════
    // Constructor
    // ═══════════════════════════════════════════════════════════════

    constructor(address _usdc, address _platformWallet, address _owner) Ownable(_owner) {
        require(_usdc != address(0), "invalid USDC");
        require(_platformWallet != address(0), "invalid platform wallet");
        usdc = IERC20(_usdc);
        platformWallet = _platformWallet;
    }

    // ═══════════════════════════════════════════════════════════════
    // Core Functions
    // ═══════════════════════════════════════════════════════════════

    function createListing(
        string calldata linkId,
        string calldata title,
        string calldata description,
        string calldata actualLink,
        int256 extraBonus,
        uint256 maxClaims
    ) external whenNotPaused nonReentrant {
        require(maxClaims > 0, "maxClaims > 0");
        require(listings[linkId].creator == address(0), "linkId exists");
        require(bytes(title).length > 0, "title required");
        require(bytes(actualLink).length > 0, "link required");
        require(extraBonus >= 0, "bonus must be >= 0");

        if (extraBonus > 0) {
            uint256 totalDeposit = uint256(extraBonus) * maxClaims;
            require(totalValueLocked + totalDeposit <= MAX_TVL, "exceeds MAX_TVL");
            require(usdc.transferFrom(msg.sender, address(this), totalDeposit), "USDC transfer failed");
            totalValueLocked += totalDeposit;
        }

        listings[linkId] = Listing({
            creator: msg.sender,
            title: title,
            description: description,
            actualLink: actualLink,
            extraBonus: extraBonus,
            maxClaims: maxClaims,
            claimedCount: 0,
            settledCount: 0,
            cancelledCount: 0,
            completed: false,
            boostedUntil: 0,
            isFeatured: false,
            deactivated: false,
            claimTimeout: 0
        });

        if (!linkIdInList[linkId]) {
            linkIdList.push(linkId);
            linkIdInList[linkId] = true;
        }

        emit ListingCreated(linkId, title, msg.sender, extraBonus, maxClaims);
    }

    function claim(string calldata linkId) external whenNotPaused nonReentrant {
        Listing storage listing = listings[linkId];
        require(listing.creator != address(0), "link not found");
        require(listing.creator != msg.sender, "cannot claim own link");
        require(!listing.completed, "link completed");
        require(!listing.deactivated, "link deactivated");
        require(listing.claimedCount < listing.maxClaims, "max claims reached");
        require(!hasClaimed[linkId][msg.sender], "already claimed");

        uint256 claimId = nextClaimId++;

        listing.claimedCount++;
        hasClaimed[linkId][msg.sender] = true;

        claims[claimId] = Claim({
            linkId: linkId,
            claimant: msg.sender,
            status: ClaimStatus.Pending,
            createdAt: block.timestamp,
            confirmedAt: 0,
            notes: "",
            contact: ""
        });

        emit Claimed(claimId, linkId, msg.sender);
    }

    function confirm(uint256 claimId, string calldata notes, string calldata contact)
        external whenNotPaused nonReentrant onlyPending(claimId)
    {
        Claim storage claim_ = claims[claimId];
        require(claim_.claimant == msg.sender, "not the claimant");
        require(bytes(notes).length > 0, "evidence required");

        claim_.status = ClaimStatus.Confirmed;
        claim_.confirmedAt = block.timestamp;
        claim_.notes = notes;
        claim_.contact = contact;

        emit Confirmed(claimId, notes, contact);
    }

    function settle(uint256 claimId) external whenNotPaused nonReentrant onlyConfirmed(claimId) {
        Claim storage claim_ = claims[claimId];
        Listing storage listing = listings[claim_.linkId];
        require(listing.creator == msg.sender, "not the creator");
        _settle(claimId, listing);
    }

    function rejectClaim(uint256 claimId) external whenNotPaused nonReentrant {
        Claim storage claim_ = claims[claimId];
        require(claim_.claimant != address(0), "claim does not exist");
        require(claim_.status == ClaimStatus.Pending || claim_.status == ClaimStatus.Confirmed, "not pending or confirmed");

        Listing storage listing = listings[claim_.linkId];
        require(listing.creator == msg.sender, "not the creator");

        bool wasPending = (claim_.status == ClaimStatus.Pending);

        claim_.status = ClaimStatus.Cancelled;
        listing.cancelledCount++;

        if (wasPending) {
            listing.claimedCount--;
            hasClaimed[claim_.linkId][claim_.claimant] = false;
        }

        if (listing.extraBonus > 0) {
            uint256 amount = uint256(listing.extraBonus);
            require(usdc.transfer(listing.creator, amount), "USDC refund failed");
            totalValueLocked -= amount;
        }

        _checkCompletion(listing, claim_.linkId);
        emit Rejected(claimId);
    }

    function cancel(uint256 claimId) external whenNotPaused nonReentrant onlyPending(claimId) {
        Claim storage claim_ = claims[claimId];
        require(claim_.claimant == msg.sender, "not the claimant");

        Listing storage listing = listings[claim_.linkId];

        claim_.status = ClaimStatus.Cancelled;
        listing.cancelledCount++;

        if (listing.extraBonus > 0) {
            uint256 amount = uint256(listing.extraBonus);
            require(usdc.transfer(listing.creator, amount), "USDC refund failed");
            totalValueLocked -= amount;
        }

        _checkCompletion(listing, claim_.linkId);
        emit Cancelled(claimId);
    }

    // ═══════════════════════════════════════════════════════════════
    // [v11] Listing 下架 / 重新上架
    // ═══════════════════════════════════════════════════════════════

    /// @notice 下架链接（仅发布者）
    function deactivateListing(string calldata linkId) external whenNotPaused {
        Listing storage listing = listings[linkId];
        require(listing.creator == msg.sender, "not the creator");
        require(listing.creator != address(0), "link not found");
        require(!listing.deactivated, "already deactivated");

        listing.deactivated = true;
        emit ListingDeactivated(linkId);
    }

    /// @notice 重新上架（仅发布者）
    function reactivateListing(string calldata linkId) external whenNotPaused {
        Listing storage listing = listings[linkId];
        require(listing.creator == msg.sender, "not the creator");
        require(listing.creator != address(0), "link not found");
        require(listing.deactivated, "not deactivated");

        listing.deactivated = false;
        emit ListingReactivated(linkId);
    }

    // ═══════════════════════════════════════════════════════════════
    // [v11] Claim 超时管理
    // ═══════════════════════════════════════════════════════════════

    /// @notice 设置 claim 超时时长（仅发布者，0=不限时）
    function setClaimTimeout(string calldata linkId, uint256 timeout) external {
        Listing storage listing = listings[linkId];
        require(listing.creator == msg.sender, "not the creator");
        require(listing.creator != address(0), "link not found");
        require(timeout <= MAX_CLAIM_TIMEOUT, "timeout too long");

        listing.claimTimeout = timeout;
        emit ClaimTimeoutSet(linkId, timeout);
    }

    /// @notice 过期超时未确认的 claim（仅发布者）
    function expireStaleClaim(uint256 claimId) external whenNotPaused nonReentrant {
        Claim storage claim_ = claims[claimId];
        require(claim_.claimant != address(0), "claim does not exist");
        require(claim_.status == ClaimStatus.Pending, "not pending");

        Listing storage listing = listings[claim_.linkId];
        require(listing.creator == msg.sender, "not the creator");
        require(listing.claimTimeout > 0, "no timeout set");
        require(block.timestamp > claim_.createdAt + listing.claimTimeout, "not yet expired");

        claim_.status = ClaimStatus.Cancelled;
        listing.cancelledCount++;

        if (listing.extraBonus > 0) {
            uint256 amount = uint256(listing.extraBonus);
            require(usdc.transfer(listing.creator, amount), "USDC refund failed");
            totalValueLocked -= amount;
        }

        _checkCompletion(listing, claim_.linkId);
        emit ClaimExpired(claimId, claim_.linkId);
    }

    // ═══════════════════════════════════════════════════════════════
    // Internal
    // ═══════════════════════════════════════════════════════════════

    function _settle(uint256 claimId, Listing storage listing) internal {
        Claim storage claim_ = claims[claimId];
        int256 bonus = listing.extraBonus;

        claim_.status = ClaimStatus.Settled;
        listing.settledCount++;

        if (bonus > 0) {
            uint256 amount = uint256(bonus);
            uint256 fee = (amount * platformFee) / FEE_DENOMINATOR;
            uint256 reward = amount - fee;

            require(usdc.transfer(claim_.claimant, reward), "reward transfer failed");
            require(usdc.transfer(platformWallet, fee), "fee transfer failed");

            totalValueLocked -= amount;
            emit Settled(claimId, reward, fee);
        } else {
            emit Settled(claimId, 0, 0);
        }

        _checkCompletion(listing, claim_.linkId);
    }

    function _checkCompletion(Listing storage listing, string memory linkId) internal {
        if (listing.settledCount + listing.cancelledCount == listing.maxClaims) {
            listing.completed = true;
            emit ListingCompleted(linkId);
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // Owner Functions
    // ═══════════════════════════════════════════════════════════════

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    function setPlatformFee(uint256 newFee) external onlyOwner {
        require(newFee <= MAX_FEE, "fee exceeds max");
        uint256 oldFee = platformFee;
        platformFee = newFee;
        emit PlatformFeeUpdated(oldFee, newFee);
    }

    function setPlatformWallet(address newWallet) external onlyOwner {
        require(newWallet != address(0), "invalid address");
        address oldWallet = platformWallet;
        platformWallet = newWallet;
        emit PlatformWalletUpdated(oldWallet, newWallet);
    }

    function setBoostPrice(uint256 newPrice) external onlyOwner {
        uint256 oldPrice = boostPricePerDay;
        boostPricePerDay = newPrice;
        emit BoostPriceUpdated(oldPrice, newPrice);
    }

    function setFeatured(string calldata linkId, bool featured) external onlyOwner {
        require(listings[linkId].creator != address(0), "link not found");
        listings[linkId].isFeatured = featured;
        emit ListingFeatured(linkId, featured);
    }

    function boostListing(string calldata linkId, uint256 days_) external whenNotPaused nonReentrant {
        require(listings[linkId].creator == msg.sender, "not the creator");
        require(days_ > 0 && days_ <= 365, "invalid days");
        require(listings[linkId].creator != address(0), "link not found");

        uint256 cost = boostPricePerDay * days_;
        require(usdc.transferFrom(msg.sender, address(this), cost), "USDC transfer failed");

        uint256 newUntil = block.timestamp + days_ * 1 days;
        if (listings[linkId].boostedUntil > block.timestamp) {
            newUntil = listings[linkId].boostedUntil + days_ * 1 days;
        }
        listings[linkId].boostedUntil = newUntil;
        boostRevenue += cost;

        emit ListingBoosted(linkId, msg.sender, days_, cost, newUntil);
    }

    function withdrawBoostRevenue() external onlyOwner {
        uint256 amount = boostRevenue;
        require(amount > 0, "no revenue");
        boostRevenue = 0;
        require(usdc.transfer(msg.sender, amount), "USDC transfer failed");
    }

    // ═══════════════════════════════════════════════════════════════
    // View Functions
    // ═══════════════════════════════════════════════════════════════

    function getActualLink(string calldata linkId) external view returns (string memory) {
        require(hasClaimed[linkId][msg.sender], "not claimed");
        return listings[linkId].actualLink;
    }

    function getAllLinkIds() external view returns (string[] memory) {
        return linkIdList;
    }

    function getLinkIdCount() external view returns (uint256) {
        return linkIdList.length;
    }

    function getFeaturedLinkIds() external view returns (string[] memory) {
        uint256 count = 0;
        for (uint256 i = 0; i < linkIdList.length; i++) {
            if (listings[linkIdList[i]].isFeatured) count++;
        }
        string[] memory featured = new string[](count);
        uint256 idx = 0;
        for (uint256 i = 0; i < linkIdList.length; i++) {
            if (listings[linkIdList[i]].isFeatured) {
                featured[idx] = linkIdList[i];
                idx++;
            }
        }
        return featured;
    }
}
