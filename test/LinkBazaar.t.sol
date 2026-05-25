// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/LinkBazaar.sol";
import "../src/MockUSDC.sol";

/**
 * @title LinkBazaar Test Suite
 * @notice 覆盖核心流程、访问控制、资金安全、置顶功能、Owner 权限
 *
 * 测试用户映射：
 *   - owner:   合约 owner (this contract)
 *   - publisher: 发布者 (address(1))
 *   - claimantA: 领取者A (address(2))
 *   - claimantB: 领取者B (address(3))
 *   - stranger: 第三方 (address(4))
 *   - platformWallet: 平台收款地址 (address(5))
 */
contract LinkBazaarTest is Test {
    LinkBazaar public lb;
    MockUSDC public usdc;

    address public publisher = address(1);
    address public claimantA = address(2);
    address public claimantB = address(3);
    address public stranger = address(4);
    address public platformWallet = address(5);

    string constant LINK_ID = "test-link-001";
    string constant TITLE = unicode"测试链接";
    string constant DESC = unicode"这是一个测试链接的详细说明";
    string constant ACTUAL_LINK = "https://example.com/test";
    int256 constant BONUS = 100 * 1e6; // 100 USDC
    uint256 constant MAX_CLAIMS = 3;
    uint256 constant ONE_USDC = 1_000_000; // 6 decimals

    // ── 事件签名 ────────────────────────────────────────────
    event ListingCreated(string linkId, string title, address indexed creator, int256 extraBonus, uint256 maxClaims);
    event Claimed(uint256 indexed claimId, string linkId, address indexed claimant);
    event Confirmed(uint256 indexed claimId, string notes, string contact);
    event Settled(uint256 indexed claimId, uint256 rewardAmount, uint256 feeAmount);
    event Rejected(uint256 indexed claimId);
    event Cancelled(uint256 indexed claimId);
    event ListingCompleted(string linkId);
    event ListingBoosted(string linkId, address indexed publisher, uint256 days_, uint256 cost, uint256 boostedUntil);
    event ListingFeatured(string linkId, bool featured);

    // ── setUp ──────────────────────────────────────────────
    function setUp() public {
        usdc = new MockUSDC();
        lb = new LinkBazaar(address(usdc), platformWallet, address(this));

        // 给 publisher 充 USDC 和 ETH
        usdc.mint(publisher, 100_000 * ONE_USDC);
        vm.deal(publisher, 10 ether);
        vm.deal(claimantA, 10 ether);
        vm.deal(claimantB, 10 ether);
        vm.deal(stranger, 10 ether);
    }

    // ════════════════════════════════════════════════════════
    // 1. 正向流程
    // ════════════════════════════════════════════════════════

    function test_CreateListing_Tracking() public {
        // 零返利（纯追踪模式）
        vm.prank(publisher);
        vm.expectEmit(true, true, true, true);
        emit ListingCreated(LINK_ID, TITLE, publisher, 0, MAX_CLAIMS);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, 0, MAX_CLAIMS);

        // 验证链上数据
        (address creator, string memory title,,,,,,,,,,) = lb.listings(LINK_ID);
        assertEq(creator, publisher);
        assertEq(title, TITLE);
        assertEq(lb.totalValueLocked(), 0);
        assertEq(lb.getLinkIdCount(), 1);
    }

    function test_CreateListing_WithBonus() public {
        uint256 totalDeposit = uint256(BONUS) * MAX_CLAIMS;

        vm.prank(publisher);
        usdc.approve(address(lb), totalDeposit);

        vm.prank(publisher);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, BONUS, MAX_CLAIMS);

        // 验证资金已托管
        assertEq(usdc.balanceOf(address(lb)), totalDeposit);
        assertEq(lb.totalValueLocked(), totalDeposit);
        assertEq(lb.getLinkIdCount(), 1);
    }

    function test_Claim_Success() public {
        _createTrackingListing();

        vm.prank(claimantA);
        vm.expectEmit(true, true, true, true);
        emit Claimed(0, LINK_ID, claimantA);
        lb.claim(LINK_ID);

        // 验证 claim 记录
        (string memory claimLinkId,,,,,,) = lb.claims(0);
        assertEq(claimLinkId, LINK_ID);

        // 验证 listing 计数
        (,,,,,, uint256 claimedCount,,,,,) = lb.listings(LINK_ID);
        assertEq(claimedCount, 1);
    }

    function test_GetActualLink_AfterClaim() public {
        _createTrackingListing();

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        vm.prank(claimantA);
        string memory link = lb.getActualLink(LINK_ID);
        assertEq(link, ACTUAL_LINK);
    }

    function test_Confirm_Success() public {
        _createAndClaim();

        vm.prank(claimantA);
        lb.confirm(0, unicode"已购买，订单#ABC123", "telegram:@user");

        // 验证状态
        (,,,, uint256 confirmedAt, string memory notes, string memory contact) = lb.claims(0);
        assertEq(confirmedAt, block.timestamp);
        assertEq(notes, unicode"已购买，订单#ABC123");
        assertEq(contact, "telegram:@user");
    }

    function test_Settle_FullFlow() public {
        // publisher 创建带返利链接
        uint256 totalDeposit = uint256(BONUS) * MAX_CLAIMS;
        vm.startPrank(publisher);
        usdc.approve(address(lb), totalDeposit);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, BONUS, MAX_CLAIMS);
        vm.stopPrank();

        // claimantA 领取
        vm.prank(claimantA);
        lb.claim(LINK_ID);

        // claimantA 确认
        vm.prank(claimantA);
        lb.confirm(0, unicode"已注册购买", "");

        // publisher 结算
        uint256 expectedFee = uint256(BONUS) * 500 / 10000; // 5%
        uint256 expectedReward = uint256(BONUS) - expectedFee;

        uint256 claimantBalBefore = usdc.balanceOf(claimantA);
        uint256 platformBalBefore = usdc.balanceOf(platformWallet);

        vm.prank(publisher);
        vm.expectEmit(true, true, true, true);
        emit Settled(0, expectedReward, expectedFee);
        lb.settle(0);

        // 验证资金流向
        assertEq(usdc.balanceOf(claimantA), claimantBalBefore + expectedReward);
        assertEq(usdc.balanceOf(platformWallet), platformBalBefore + expectedFee);
        assertEq(usdc.balanceOf(address(lb)), totalDeposit - uint256(BONUS)); // 发布者预付-已结算
    }

    function test_Settle_NoBonus_FullFlow() public {
        // 零返利完整流程
        _createTrackingListing();
        vm.prank(claimantA);
        lb.claim(LINK_ID);
        vm.prank(claimantA);
        lb.confirm(0, "done", "");

        uint256 claimantBalBefore = usdc.balanceOf(claimantA);

        vm.prank(publisher);
        lb.settle(0);

        // 零返利不转资金
        assertEq(usdc.balanceOf(claimantA), claimantBalBefore);
    }

    function test_ListingCompletion_AfterFullClaims() public {
        uint256 totalDeposit = uint256(BONUS) * MAX_CLAIMS;
        vm.startPrank(publisher);
        usdc.approve(address(lb), totalDeposit);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, BONUS, MAX_CLAIMS);
        vm.stopPrank();

        // 3个领取者各领取并确认
        address[3] memory claimants = [claimantA, claimantB, stranger];
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(claimants[i]);
            lb.claim(LINK_ID);
            vm.prank(claimants[i]);
            lb.confirm(i, "ok", "");
        }

        // 结算全部3个
        vm.startPrank(publisher);
        lb.settle(0);
        lb.settle(1);
        lb.settle(2);
        vm.stopPrank();

        // 验证 completed
        (,,,,,,,,, bool completed,,) = lb.listings(LINK_ID);
        assertTrue(completed);
    }

    // ════════════════════════════════════════════════════════
    // 2. 访问控制（逆向测试）
    // ════════════════════════════════════════════════════════

    function test_CannotClaimOwnLink() public {
        _createTrackingListing();
        vm.prank(publisher);
        vm.expectRevert("cannot claim own link");
        lb.claim(LINK_ID);
    }

    function test_CannotDoubleClaim() public {
        _createAndClaim();
        vm.prank(claimantA);
        vm.expectRevert("already claimed");
        lb.claim(LINK_ID);
    }

    function test_CannotClaimFull() public {
        _createWithBonus();

        vm.startPrank(claimantA);
        lb.claim(LINK_ID);
        lb.confirm(0, "ok", "");
        vm.stopPrank();

        vm.startPrank(claimantB);
        lb.claim(LINK_ID);
        lb.confirm(1, "ok", "");
        vm.stopPrank();

        vm.prank(stranger);
        lb.claim(LINK_ID);
        vm.prank(stranger);
        lb.confirm(2, "ok", "");

        // MAX_CLAIMS=3, 已满
        address dummy = address(6);
        vm.deal(dummy, 1 ether);
        vm.prank(dummy);
        vm.expectRevert("max claims reached");
        lb.claim(LINK_ID);
    }

    function test_CannotClaimCompleted() public {
        test_ListingCompletion_AfterFullClaims();

        address dummy = address(6);
        vm.deal(dummy, 1 ether);
        vm.prank(dummy);
        vm.expectRevert("link completed");
        lb.claim(LINK_ID);
    }

    function test_ConfirmOnlyClaimant() public {
        _createAndClaim();
        vm.prank(stranger);
        vm.expectRevert("not the claimant");
        lb.confirm(0, "fake", "");
    }

    function test_SettleOnlyCreator() public {
        _createAndConfirm();
        vm.prank(stranger);
        vm.expectRevert("not the creator");
        lb.settle(0);
    }

    function test_RejectOnlyCreator() public {
        _createAndConfirm();
        vm.prank(stranger);
        vm.expectRevert("not the creator");
        lb.rejectClaim(0);
    }

    function test_CancelOnlyClaimant() public {
        _createAndClaim();
        vm.prank(stranger);
        vm.expectRevert("not the claimant");
        lb.cancel(0);
    }

    function test_CannotConfirmTwice() public {
        _createAndClaim();
        vm.prank(claimantA);
        lb.confirm(0, "evidence", "");
        vm.prank(claimantA);
        vm.expectRevert("not pending");
        lb.confirm(0, "again", "");
    }

    function test_CannotSettlePending() public {
        _createAndClaim();
        vm.prank(publisher);
        vm.expectRevert("not confirmed");
        lb.settle(0);
    }

    function test_CannotSettleSettled() public {
        test_Settle_FullFlow(); // 已结算
        vm.prank(publisher);
        vm.expectRevert("not confirmed");
        lb.settle(0);
    }

    function test_CannotRejectTwice() public {
        _createAndConfirm();
        vm.prank(publisher);
        lb.rejectClaim(0);
        vm.prank(publisher);
        vm.expectRevert("not confirmed");
        lb.rejectClaim(0);
    }

    function test_CancelTwice() public {
        _createAndClaim();
        vm.prank(claimantA);
        lb.cancel(0);
        vm.prank(claimantA);
        vm.expectRevert("not pending");
        lb.cancel(0);
    }

    // ════════════════════════════════════════════════════════
    // 3. 输入验证
    // ════════════════════════════════════════════════════════

    function test_CreateListing_DuplicateLinkId() public {
        _createTrackingListing();
        vm.prank(publisher);
        vm.expectRevert("linkId exists");
        lb.createListing(LINK_ID, "other", "", "https://x.com", 0, 1);
    }

    function test_CreateListing_MaxClaimsZero() public {
        vm.prank(publisher);
        vm.expectRevert("maxClaims > 0");
        lb.createListing("link-002", "test", "", "https://x.com", 0, 0);
    }

    function test_CreateListing_NoTitle() public {
        vm.prank(publisher);
        vm.expectRevert("title required");
        lb.createListing("link-002", "", "", "https://x.com", 0, 1);
    }

    function test_CreateListing_NoLink() public {
        vm.prank(publisher);
        vm.expectRevert("link required");
        lb.createListing("link-002", "test", "", "", 0, 1);
    }

    function test_CreateListing_NegativeBonus() public {
        vm.prank(publisher);
        vm.expectRevert("bonus must be >= 0");
        lb.createListing("link-002", "test", "", "https://x.com", -1, 1);
    }

    function test_CreateListing_ConfirmNoEvidence() public {
        _createAndClaim();
        vm.prank(claimantA);
        vm.expectRevert("evidence required");
        lb.confirm(0, "", "");
    }

    function test_BoostMaxDays() public {
        _createTrackingListing();
        vm.prank(publisher);
        vm.expectRevert("invalid days");
        lb.boostListing(LINK_ID, 366);
    }

    function test_BoostZeroDays() public {
        _createTrackingListing();
        vm.prank(publisher);
        vm.expectRevert("invalid days");
        lb.boostListing(LINK_ID, 0);
    }

    // ════════════════════════════════════════════════════════
    // 4. 资金安全
    // ════════════════════════════════════════════════════════

    function test_RejectClaim_Refund() public {
        _createAndConfirm();

        uint256 publisherBalBefore = usdc.balanceOf(publisher);
        uint256 tvlBefore = lb.totalValueLocked();

        vm.prank(publisher);
        lb.rejectClaim(0);

        uint256 publisherBalAfter = usdc.balanceOf(publisher);
        uint256 tvlAfter = lb.totalValueLocked();

        assertEq(publisherBalAfter, publisherBalBefore + uint256(BONUS));
        assertEq(tvlAfter, tvlBefore - uint256(BONUS));
    }

    function test_RejectClaim_NoBonus_NoTransfer() public {
        _createAndClaim();
        vm.prank(claimantA);
        lb.confirm(0, "done", "");

        uint256 publisherBalBefore = usdc.balanceOf(publisher);
        vm.prank(publisher);
        lb.rejectClaim(0);
        uint256 publisherBalAfter = usdc.balanceOf(publisher);

        assertEq(publisherBalAfter, publisherBalBefore); // 零返利不退款
    }

    function test_Cancel_Refund() public {
        // 创建带返利链接 → 领取（不确认，保持 Pending）
        uint256 totalDeposit = uint256(BONUS) * MAX_CLAIMS;
        vm.startPrank(publisher);
        usdc.approve(address(lb), totalDeposit);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, BONUS, MAX_CLAIMS);
        vm.stopPrank();

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        uint256 publisherBalBefore = usdc.balanceOf(publisher);
        uint256 tvlBefore = lb.totalValueLocked();

        // 领取者取消（claim 仍在 Pending 状态）
        vm.prank(claimantA);
        lb.cancel(0);

        uint256 publisherBalAfter = usdc.balanceOf(publisher);
        uint256 tvlAfter = lb.totalValueLocked();

        assertEq(publisherBalAfter, publisherBalBefore + uint256(BONUS));
        assertEq(tvlAfter, tvlBefore - uint256(BONUS));
    }

    function test_MaxTVL_Enforced() public {
        // 铸造大量 USDC 给 publisher
        usdc.mint(publisher, 20_000 * ONE_USDC);
        uint256 hugeBonus = 11_000 * ONE_USDC; // 11_000 USDC, 超过 MAX_TVL(10_000)

        vm.startPrank(publisher);
        usdc.approve(address(lb), hugeBonus * 2);
        vm.expectRevert("exceeds MAX_TVL");
        lb.createListing("big-link", "big", "", "https://x.com", int256(hugeBonus), 1);
        vm.stopPrank();
    }

    function test_Settle_Fee() public {
        test_Settle_FullFlow();

        // 验证 platformWallet 收到 5% 费用
        uint256 expectedFee = uint256(BONUS) * 500 / 10000;
        assertGe(usdc.balanceOf(platformWallet), expectedFee);
    }

    function test_Reject_Then_CreateSameLinkId() public {
        // 验证驳回后可以重新创建同名链接吗？不行，linkId 是永久唯一
        _createAndConfirm();
        vm.prank(publisher);
        lb.rejectClaim(0);

        vm.prank(publisher);
        vm.expectRevert("linkId exists");
        lb.createListing(LINK_ID, "new", "", "https://new.com", 0, 1);
    }

    // ════════════════════════════════════════════════════════
    // 5. 置顶功能
    // ════════════════════════════════════════════════════════

    function test_BoostListing() public {
        _createTrackingListing();

        uint256 boostCost = lb.boostPricePerDay() * 3; // 3天
        vm.startPrank(publisher);
        usdc.approve(address(lb), boostCost);
        lb.boostListing(LINK_ID, 3);
        vm.stopPrank();

        (,,,,,,,,,, uint256 boostedUntil,) = lb.listings(LINK_ID);
        assertEq(boostedUntil, block.timestamp + 3 days);
        assertGt(lb.boostRevenue(), 0);
    }

    function test_Boost_Extend() public {
        _createTrackingListing();

        uint256 cost = lb.boostPricePerDay() * 3;
        vm.startPrank(publisher);
        usdc.approve(address(lb), cost * 2);

        // 第一次置顶 3 天
        lb.boostListing(LINK_ID, 3);
        (,,,,,,,,,, uint256 firstUntil,) = lb.listings(LINK_ID);
        assertEq(firstUntil, block.timestamp + 3 days);

        // 第二次置顶 3 天（续期）
        lb.boostListing(LINK_ID, 3);
        (,,,,,,,,,, uint256 secondUntil,) = lb.listings(LINK_ID);
        assertEq(secondUntil, firstUntil + 3 days);
        vm.stopPrank();
    }

    function test_Boost_OnlyCreator() public {
        _createTrackingListing();
        vm.prank(stranger);
        vm.expectRevert("not the creator");
        lb.boostListing(LINK_ID, 1);
    }

    // ════════════════════════════════════════════════════════
    // 6. Owner 权限
    // ════════════════════════════════════════════════════════

    function test_SetPlatformFee() public {
        uint256 oldFee = lb.platformFee();
        lb.setPlatformFee(700); // 7%
        assertEq(lb.platformFee(), 700);
        assertEq(oldFee, 500);
    }

    function test_SetPlatformFee_Max() public {
        vm.expectRevert("fee exceeds max");
        lb.setPlatformFee(1001); // > 10%
    }

    function test_SetPlatformWallet() public {
        address newWallet = address(42);
        lb.setPlatformWallet(newWallet);
        assertEq(lb.platformWallet(), newWallet);
    }

    function test_SetPlatformWallet_Zero() public {
        vm.expectRevert("invalid address");
        lb.setPlatformWallet(address(0));
    }

    function test_SetFeatured() public {
        _createTrackingListing();
        lb.setFeatured(LINK_ID, true);
        (,,,,,,,,,,, bool featured) = lb.listings(LINK_ID);
        assertTrue(featured);

        // 验证 getFeaturedLinkIds
        string[] memory featuredIds = lb.getFeaturedLinkIds();
        assertEq(featuredIds.length, 1);
        assertEq(featuredIds[0], LINK_ID);

        // 取消推荐
        lb.setFeatured(LINK_ID, false);
        featuredIds = lb.getFeaturedLinkIds();
        assertEq(featuredIds.length, 0);
    }

    function test_SetFeatured_Nonexistent() public {
        vm.expectRevert("link not found");
        lb.setFeatured("nonexistent", true);
    }

    function test_OnlyOwner_CanSetFee() public {
        vm.prank(stranger);
        vm.expectRevert();
        lb.setPlatformFee(600);
    }

    function test_OnlyOwner_CanPause() public {
        vm.prank(stranger);
        vm.expectRevert();
        lb.pause();
    }

    function test_Pause_BlocksActions() public {
        _createTrackingListing();
        lb.pause();

        vm.prank(claimantA);
        vm.expectRevert();
        lb.claim(LINK_ID);
    }

    function test_Unpause_Resumes() public {
        _createTrackingListing();
        lb.pause();
        lb.unpause();

        vm.prank(claimantA);
        lb.claim(LINK_ID);
        assertEq(lb.getLinkIdCount(), 1);
    }

    function test_WithdrawBoostRevenue() public {
        _createTrackingListing();
        vm.startPrank(publisher);
        usdc.approve(address(lb), lb.boostPricePerDay() * 1);
        lb.boostListing(LINK_ID, 1);
        vm.stopPrank();

        uint256 revenue = lb.boostRevenue();
        assertGt(revenue, 0);

        uint256 balBefore = usdc.balanceOf(address(this));
        lb.withdrawBoostRevenue();
        assertEq(usdc.balanceOf(address(this)), balBefore + revenue);
        assertEq(lb.boostRevenue(), 0);
    }

    function test_WithdrawBoostRevenue_Zero() public {
        vm.expectRevert("no revenue");
        lb.withdrawBoostRevenue();
    }

    function test_GetAllLinkIds() public {
        string[] memory ids = lb.getAllLinkIds();
        assertEq(ids.length, 0);

        _createTrackingListing();
        ids = lb.getAllLinkIds();
        assertEq(ids.length, 1);
        assertEq(ids[0], LINK_ID);
    }

    // ════════════════════════════════════════════════════════
    // 辅助方法
    // ════════════════════════════════════════════════════════

    function _createTrackingListing() internal {
        vm.prank(publisher);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, 0, MAX_CLAIMS);
    }

    function _createWithBonus() internal {
        uint256 totalDeposit = uint256(BONUS) * MAX_CLAIMS;
        vm.startPrank(publisher);
        usdc.approve(address(lb), totalDeposit);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, BONUS, MAX_CLAIMS);
        vm.stopPrank();
    }

    function _createAndClaim() internal {
        _createTrackingListing();
        vm.prank(claimantA);
        lb.claim(LINK_ID);
    }

    function _createAndConfirm() internal {
        _createWithBonus();
        vm.prank(claimantA);
        lb.claim(LINK_ID);
        vm.prank(claimantA);
        lb.confirm(0, unicode"已注册购买", "telegram:@user");
    }
}
