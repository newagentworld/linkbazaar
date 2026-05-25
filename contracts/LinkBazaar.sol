// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * @title LinkBazaar
 * @notice C2C 推广链接集市。发布者出 USDC 推广链接，领取者使用后提交凭证，发布者审核结算。
 *
 * 纯发布者付费模式（extra_bonus >= 0）：
 *   extra_bonus > 0 : 发布者出钱，预付到合约，结算后扣平台费发给领取者
 *   extra_bonus = 0 : 纯追踪，无资金转移
 *
 * 状态流转：
 *   createListing → claim → confirm(附凭证) → settle (发布者通过)
 *                                           ↘ rejectClaim (发布者驳回)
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

    // ═══════════════════════════════════════════════════════════════
    // State
    // ═══════════════════════════════════════════════════════════════

    /// @notice USDC 代币合约地址
    IERC20 public immutable usdc;

    /// @notice 平台收款地址
    address public platformWallet;

    /// @notice 平台费率，单位基点 (默认 500 = 5%)
    uint256 public platformFee = 500;

    /// @notice 当前托管总金额
    uint256 public totalValueLocked;

    /// @notice 下一个 Claim ID
    uint256 public nextClaimId;

    /// @notice Claim 状态枚举
    enum ClaimStatus {
        Pending,
        Confirmed,
        Settled,
        Cancelled
    }

    /// @notice 推广链接信息
    struct Listing {
        address creator;        // 发布者
        string title;           // 公开标题
        string description;     // 详情页说明
        string actualLink;      // 真实链接内容（仅领取后可见）
        int256 extraBonus;      // 每条返利（>= 0）
        uint256 maxClaims;      // 最大领取次数
        uint256 claimedCount;
        uint256 settledCount;
        uint256 cancelledCount;
        bool completed;
    }

    /// @notice 领取记录
    struct Claim {
        string linkId;
        address claimant;
        ClaimStatus status;
        uint256 createdAt;
        uint256 confirmedAt;
        string notes;
        string contact;
    }

    /// @notice linkId → Listing
    mapping(string => Listing) public listings;

    /// @notice claimId → Claim
    mapping(uint256 => Claim) public claims;

    /// @notice linkId → 领取者地址 → 是否已领取
    mapping(string => mapping(address => bool)) public hasClaimed;

    /// @notice 所有 linkId 列表
    string[] private linkIdList;

    /// @notice linkId → 是否在列表中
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

    /**
     * @notice 创建推广链接
     * @param linkId 短标识（如 "deal-001"，前端搜索索引用）
     * @param title 公开标题
     * @param description 详细说明
     * @param actualLink 真实链接内容（仅领取后可见）
     * @param extraBonus 每条返利（>= 0，发布者预付）
     * @param maxClaims 最大领取次数
     */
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
            completed: false
        });

        if (!linkIdInList[linkId]) {
            linkIdList.push(linkId);
            linkIdInList[linkId] = true;
        }

        emit ListingCreated(linkId, title, msg.sender, extraBonus, maxClaims);
    }

    /**
     * @notice 领取链接
     * @param linkId 要领取的链接 ID
     */
    function claim(string calldata linkId) external whenNotPaused nonReentrant {
        Listing storage listing = listings[linkId];
        require(listing.creator != address(0), "link not found");
        require(listing.creator != msg.sender, "cannot claim own link");
        require(!listing.completed, "link completed");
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

    /**
     * @notice 确认成交并提交凭证
     */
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

    /**
     * @notice 结算（发布者审核通过后放款）
     */
    function settle(uint256 claimId) external whenNotPaused nonReentrant onlyConfirmed(claimId) {
        Claim storage claim_ = claims[claimId];
        Listing storage listing = listings[claim_.linkId];
        require(listing.creator == msg.sender, "not the creator");
        _settle(claimId, listing);
    }

    /**
     * @notice 驳回（发布者审核不通过）
     */
    function rejectClaim(uint256 claimId) external whenNotPaused nonReentrant onlyConfirmed(claimId) {
        Claim storage claim_ = claims[claimId];
        Listing storage listing = listings[claim_.linkId];
        require(listing.creator == msg.sender, "not the creator");

        claim_.status = ClaimStatus.Cancelled;
        listing.cancelledCount++;

        // extra_bonus > 0：返还发布者预付的资金
        if (listing.extraBonus > 0) {
            uint256 amount = uint256(listing.extraBonus);
            require(usdc.transfer(listing.creator, amount), "USDC refund failed");
            totalValueLocked -= amount;
        }

        _checkCompletion(listing, claim_.linkId);
        emit Rejected(claimId);
    }

    /**
     * @notice 领取者取消（仅 Pending 状态可取消）
     */
    function cancel(uint256 claimId) external whenNotPaused nonReentrant onlyPending(claimId) {
        Claim storage claim_ = claims[claimId];
        require(claim_.claimant == msg.sender, "not the claimant");

        Listing storage listing = listings[claim_.linkId];

        claim_.status = ClaimStatus.Cancelled;
        listing.cancelledCount++;

        // extra_bonus > 0：返还发布者预付的资金
        if (listing.extraBonus > 0) {
            uint256 amount = uint256(listing.extraBonus);
            require(usdc.transfer(listing.creator, amount), "USDC refund failed");
            totalValueLocked -= amount;
        }

        _checkCompletion(listing, claim_.linkId);
        emit Cancelled(claimId);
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

    // ═══════════════════════════════════════════════════════════════
    // View Functions
    // ═══════════════════════════════════════════════════════════════

    /// @notice 获取实际链接（仅已领取该链接的地址可获取）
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
}
