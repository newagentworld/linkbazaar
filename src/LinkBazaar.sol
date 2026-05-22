// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * @title LinkBazaar
 * @notice C2C 推广链接集市。用户可以发布推广链接，设定额外返利（extra_bonus），
 *         其他人领取链接后完成交易，合约自动结算资金。
 *
 * 状态流转：
 *   createListing → claim → confirm → settle
 *                            ↘ cancel
 *
 * extra_bonus > 0 : 发布者出钱（预付全部返利到合约）
 * extra_bonus < 0 : 领取者付费（领取时锁定到合约）
 * extra_bonus = 0 : 纯追踪，无资金转移
 */
contract LinkBazaar is Ownable, Pausable, ReentrancyGuard {
    // ═══════════════════════════════════════════════════════════════
    // Constants
    // ═══════════════════════════════════════════════════════════════

    /// @notice 最大托管总金额上限 (10,000 USDC)
    uint256 public constant MAX_TVL = 10_000 * 1e6;

    /// @notice 平台费率上限 (10%)
    uint256 public constant MAX_FEE = 1000;

    /// @notice 超时自动结算等待期
    uint256 public constant AUTO_SETTLE_DELAY = 3 days;

    /// @notice 费率分母 (10000 = 100%)
    uint256 public constant FEE_DENOMINATOR = 10_000;

    // ═══════════════════════════════════════════════════════════════
    // State
    // ═══════════════════════════════════════════════════════════════

    /// @notice USDC 代币合约地址
    IERC20 public immutable usdc;

    /// @notice 平台收款地址（收取平台费）
    address public platformWallet;

    /// @notice 平台费率，单位基点 (默认 500 = 5%)
    uint256 public platformFee = 500;

    /// @notice 当前托管总金额（用于 TVL 上限检查）
    uint256 public totalValueLocked;

    /// @notice 下一个 Claim ID（自动递增）
    uint256 public nextClaimId;

    /// @notice Claim 状态枚举
    enum ClaimStatus {
        Pending,    // 已领取，等待确认
        Confirmed,  // 已确认，等待结算
        Settled,    // 已结算
        Cancelled   // 已取消
    }

    /// @notice 推广链接信息
    struct Listing {
        address creator;        // 发布者
        int256 extraBonus;      // 每条链接的额外返利（正=发布者出钱，负=领取者付费）
        uint256 maxClaims;      // 最大领取次数
        uint256 claimedCount;   // 已领取次数
        uint256 settledCount;   // 已结算次数
        uint256 cancelledCount; // 已取消次数
        bool completed;         // 是否已完成
    }

    /// @notice 领取记录
    struct Claim {
        string linkId;           // 关联的链接 ID
        address claimant;        // 领取者
        ClaimStatus status;      // 当前状态
        uint256 createdAt;       // 创建时间
        uint256 confirmedAt;     // 确认时间（用于超时判断）
    }

    /// @notice linkId → Listing 映射
    mapping(string => Listing) public listings;

    /// @notice claimId → Claim 映射
    mapping(uint256 => Claim) public claims;

    /// @notice linkId → 领取者地址 → 是否已领取（去重检查）
    mapping(string => mapping(address => bool)) public hasClaimed;

    // ═══════════════════════════════════════════════════════════════
    // Events
    // ═══════════════════════════════════════════════════════════════

    event ListingCreated(string indexed linkId, address indexed creator, int256 extraBonus, uint256 maxClaims);
    event Claimed(uint256 indexed claimId, string indexed linkId, address indexed claimant);
    event Confirmed(uint256 indexed claimId);
    event Settled(uint256 indexed claimId, uint256 rewardAmount, uint256 feeAmount);
    event AutoSettled(uint256 indexed claimId);
    event Cancelled(uint256 indexed claimId);
    event ListingCompleted(string indexed linkId);
    event PlatformFeeUpdated(uint256 oldFee, uint256 newFee);
    event PlatformWalletUpdated(address indexed oldWallet, address indexed newWallet);

    // ═══════════════════════════════════════════════════════════════
    // Modifiers
    // ═══════════════════════════════════════════════════════════════

    /// @notice 检查 claim 是否存在且处于 Pending 状态
    modifier onlyPending(uint256 claimId) {
        require(claims[claimId].claimant != address(0), "claim does not exist");
        require(claims[claimId].status == ClaimStatus.Pending, "not pending");
        _;
    }

    /// @notice 检查 claim 是否存在且处于 Confirmed 状态
    modifier onlyConfirmed(uint256 claimId) {
        require(claims[claimId].claimant != address(0), "claim does not exist");
        require(claims[claimId].status == ClaimStatus.Confirmed, "not confirmed");
        _;
    }

    // ═══════════════════════════════════════════════════════════════
    // Constructor
    // ═══════════════════════════════════════════════════════════════

    /**
     * @notice 部署合约时初始化 USDC 地址、平台钱包和合约 Owner
     * @param _usdc USDC 代币合约地址
     * @param _platformWallet 平台收款地址
     * @param _owner 合约 Owner 地址
     */
    constructor(address _usdc, address _platformWallet, address _owner) Ownable(_owner) {
        require(_usdc != address(0), "invalid USDC address");
        require(_platformWallet != address(0), "invalid platform wallet");
        usdc = IERC20(_usdc);
        platformWallet = _platformWallet;
    }

    // ═══════════════════════════════════════════════════════════════
    // Core Functions
    // ═══════════════════════════════════════════════════════════════

    /**
     * @notice 创建推广链接
     * @param linkId 链外链接标识
     * @param extraBonus 每条链接的额外返利
     *   - > 0 : 发布者出钱，需预付 extraBonus × maxClaims USDC
     *   - < 0 : 领取者付费，领取时锁定 |extraBonus| USDC
     *   - = 0 : 无资金转移
     * @param maxClaims 最大领取次数（> 0）
     */
    function createListing(
        string calldata linkId,
        int256 extraBonus,
        uint256 maxClaims
    ) external whenNotPaused nonReentrant {
        require(maxClaims > 0, "maxClaims must be > 0");
        require(listings[linkId].creator == address(0), "linkId already exists");

        // = 0 是有效值（纯追踪场景）
        if (extraBonus > 0) {
            uint256 totalDeposit = uint256(extraBonus) * maxClaims;
            require(totalValueLocked + totalDeposit <= MAX_TVL, "exceeds MAX_TVL");
            require(usdc.transferFrom(msg.sender, address(this), totalDeposit), "USDC transfer failed");
            totalValueLocked += totalDeposit;
        }

        listings[linkId] = Listing({
            creator: msg.sender,
            extraBonus: extraBonus,
            maxClaims: maxClaims,
            claimedCount: 0,
            settledCount: 0,
            cancelledCount: 0,
            completed: false
        });

        emit ListingCreated(linkId, msg.sender, extraBonus, maxClaims);
    }

    /**
     * @notice 领取推广链接
     * @param linkId 要领取的链接 ID
     * @custom:revert 不能领自己的链接
     * @custom:revert 同一地址不能重复领同一链接
     * @custom:revert 已完成或已达上限的链接不能领
     */
    function claim(string calldata linkId) external whenNotPaused nonReentrant {
        Listing storage listing = listings[linkId];
        require(listing.creator != address(0), "link not found");
        require(listing.creator != msg.sender, "cannot claim own link");
        require(!listing.completed, "link already completed");
        require(listing.claimedCount < listing.maxClaims, "max claims reached");
        require(!hasClaimed[linkId][msg.sender], "already claimed this link");

        uint256 claimId = nextClaimId++;

        // extra_bonus < 0：领取者需支付 |extra_bonus| USDC
        if (listing.extraBonus < 0) {
            uint256 amount = uint256(-listing.extraBonus);
            require(totalValueLocked + amount <= MAX_TVL, "exceeds MAX_TVL");
            require(usdc.transferFrom(msg.sender, address(this), amount), "USDC transfer failed");
            totalValueLocked += amount;
        }

        listing.claimedCount++;
        hasClaimed[linkId][msg.sender] = true;

        claims[claimId] = Claim({
            linkId: linkId,
            claimant: msg.sender,
            status: ClaimStatus.Pending,
            createdAt: block.timestamp,
            confirmedAt: 0
        });

        emit Claimed(claimId, linkId, msg.sender);
    }

    /**
     * @notice 确认成交（领取者调用）
     * @param claimId 要确认的领取 ID
     */
    function confirm(uint256 claimId) external whenNotPaused nonReentrant onlyPending(claimId) {
        Claim storage claim_ = claims[claimId];
        require(claim_.claimant == msg.sender, "not the claimant");

        claim_.status = ClaimStatus.Confirmed;
        claim_.confirmedAt = block.timestamp;

        emit Confirmed(claimId);
    }

    /**
     * @notice 结算（发布者调用）
     * @param claimId 要结算的领取 ID
     */
    function settle(uint256 claimId) external whenNotPaused nonReentrant onlyConfirmed(claimId) {
        Claim storage claim_ = claims[claimId];
        Listing storage listing = listings[claim_.linkId];
        require(listing.creator == msg.sender, "not the creator");
        _settle(claimId, listing);
    }

    /**
     * @notice 超时自动结算（confirmed 超过 3 天后任何人可调用）
     * @param claimId 要结算的领取 ID
     */
    function autoSettle(uint256 claimId) external whenNotPaused nonReentrant onlyConfirmed(claimId) {
        Claim storage claim_ = claims[claimId];
        require(block.timestamp >= claim_.confirmedAt + AUTO_SETTLE_DELAY, "too early for auto-settle");

        Listing storage listing = listings[claim_.linkId];
        _settle(claimId, listing);

        emit AutoSettled(claimId);
    }

    /**
     * @notice 取消领取（领取者调用，仅 Pending 状态可取消）
     * @param claimId 要取消的领取 ID
     */
    function cancel(uint256 claimId) external whenNotPaused nonReentrant onlyPending(claimId) {
        Claim storage claim_ = claims[claimId];
        require(claim_.claimant == msg.sender, "not the claimant");

        Listing storage listing = listings[claim_.linkId];

        claim_.status = ClaimStatus.Cancelled;
        listing.cancelledCount++;

        int256 bonus = listing.extraBonus;
        if (bonus < 0) {
            // 返还领取者锁定的资金
            uint256 amount = uint256(-bonus);
            require(usdc.transfer(msg.sender, amount), "USDC refund failed");
            totalValueLocked -= amount;
        } else if (bonus > 0) {
            // 返还发布者预付的资金
            uint256 amount = uint256(bonus);
            require(usdc.transfer(listing.creator, amount), "USDC refund failed");
            totalValueLocked -= amount;
        }
        // bonus == 0: 无资金转移

        _checkCompletion(listing, claim_.linkId);

        emit Cancelled(claimId);
    }

    // ═══════════════════════════════════════════════════════════════
    // Internal
    // ═══════════════════════════════════════════════════════════════

    /**
     * @notice 结算核心逻辑（被 settle() 和 autoSettle() 共用）
     * @param claimId 结算的领取 ID
     * @param listing 关联的 Listing（storage 引用）
     *
     * 分账规则:
     *   extra_bonus > 0: 合约释放 extra_bonus 给领取者（扣 5% 平台费）
     *   extra_bonus < 0: 领取者锁定的 |extra_bonus| 释放给发布者（扣 5% 平台费）
     *   extra_bonus = 0: 无资金转移
     */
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
        } else if (bonus < 0) {
            uint256 amount = uint256(-bonus);
            uint256 fee = (amount * platformFee) / FEE_DENOMINATOR;
            uint256 reward = amount - fee;

            require(usdc.transfer(listing.creator, reward), "reward transfer failed");
            require(usdc.transfer(platformWallet, fee), "fee transfer failed");

            totalValueLocked -= amount;
            emit Settled(claimId, reward, fee);
        } else {
            // bonus == 0: 无资金转移
            emit Settled(claimId, 0, 0);
        }

        _checkCompletion(listing, claim_.linkId);
    }

    /**
     * @notice 检查链接是否已完成（settled + cancelled == maxClaims）
     */
    function _checkCompletion(Listing storage listing, string memory linkId) internal {
        if (listing.settledCount + listing.cancelledCount == listing.maxClaims) {
            listing.completed = true;
            emit ListingCompleted(linkId);
        }
    }

    // ═══════════════════════════════════════════════════════════════
    // Owner Functions
    // ═══════════════════════════════════════════════════════════════

    /// @notice 紧急暂停合约（仅 owner）
    function pause() external onlyOwner {
        _pause();
    }

    /// @notice 恢复合约（仅 owner）
    function unpause() external onlyOwner {
        _unpause();
    }

    /**
     * @notice 设置平台费率（仅 owner）
     * @param newFee 新费率，单位基点（500 = 5%，上限 MAX_FEE = 10%）
     */
    function setPlatformFee(uint256 newFee) external onlyOwner {
        require(newFee <= MAX_FEE, "fee exceeds max");
        uint256 oldFee = platformFee;
        platformFee = newFee;
        emit PlatformFeeUpdated(oldFee, newFee);
    }

    /**
     * @notice 修改平台收款地址（仅 owner）
     * @param newWallet 新收款地址
     */
    function setPlatformWallet(address newWallet) external onlyOwner {
        require(newWallet != address(0), "invalid address");
        address oldWallet = platformWallet;
        platformWallet = newWallet;
        emit PlatformWalletUpdated(oldWallet, newWallet);
    }
}
