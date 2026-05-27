// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/LinkBazaar.sol";
import "../src/MockUSDC.sol";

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
    uint256 constant ONE_USDC = 1_000_000;

    event ListingCreated(string linkId, string title, address indexed creator, int256 extraBonus, uint256 maxClaims);
    event Claimed(uint256 indexed claimId, string linkId, address indexed claimant);
    event Confirmed(uint256 indexed claimId, string notes, string contact);
    event Settled(uint256 indexed claimId, uint256 rewardAmount, uint256 feeAmount);
    event Rejected(uint256 indexed claimId);
    event Cancelled(uint256 indexed claimId);
    event ListingCompleted(string linkId);
    event ListingBoosted(string linkId, address indexed publisher, uint256 days_, uint256 cost, uint256 boostedUntil);
    event ListingFeatured(string linkId, bool featured);
    event ListingDeactivated(string linkId);
    event ListingReactivated(string linkId);
    event ClaimTimeoutSet(string linkId, uint256 timeout);
    event ClaimExpired(uint256 indexed claimId, string linkId);

    function setUp() public {
        usdc = new MockUSDC();
        lb = new LinkBazaar(address(usdc), platformWallet, address(this));

        usdc.mint(publisher, 100_000 * ONE_USDC);
        vm.deal(publisher, 10 ether);
        vm.deal(claimantA, 10 ether);
        vm.deal(claimantB, 10 ether);
        vm.deal(stranger, 10 ether);
    }

    // ════════════════════════════════════════════════════════════
    // 1. 正向流程
    // ════════════════════════════════════════════════════════════

    function test_CreateListing_Tracking() public {
        vm.prank(publisher);
        vm.expectEmit(true, true, true, true);
        emit ListingCreated(LINK_ID, TITLE, publisher, 0, MAX_CLAIMS);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, 0, MAX_CLAIMS);

        (address creator, string memory title,,,,,,,,,,,,) = lb.listings(LINK_ID);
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

        assertEq(usdc.balanceOf(address(lb)), totalDeposit);
        assertEq(lb.totalValueLocked(), totalDeposit);
    }

    function test_Claim_Success() public {
        _createTrackingListing();

        vm.prank(claimantA);
        vm.expectEmit(true, true, true, true);
        emit Claimed(0, LINK_ID, claimantA);
        lb.claim(LINK_ID);

        (string memory claimLinkId,,,,,,) = lb.claims(0);
        assertEq(claimLinkId, LINK_ID);

        (,,,,,, uint256 claimedCount,,,,,,,) = lb.listings(LINK_ID);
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

        (,,,, uint256 confirmedAt, string memory notes, string memory contact) = lb.claims(0);
        assertEq(confirmedAt, block.timestamp);
        assertEq(notes, unicode"已购买，订单#ABC123");
        assertEq(contact, "telegram:@user");
    }

    function test_Settle_FullFlow() public {
        uint256 totalDeposit = uint256(BONUS) * MAX_CLAIMS;
        vm.startPrank(publisher);
        usdc.approve(address(lb), totalDeposit);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, BONUS, MAX_CLAIMS);
        vm.stopPrank();

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        vm.prank(claimantA);
        lb.confirm(0, unicode"已注册购买", "");

        uint256 expectedFee = uint256(BONUS) * 500 / 10000;
        uint256 expectedReward = uint256(BONUS) - expectedFee;

        uint256 claimantBalBefore = usdc.balanceOf(claimantA);
        uint256 platformBalBefore = usdc.balanceOf(platformWallet);

        vm.prank(publisher);
        vm.expectEmit(true, true, true, true);
        emit Settled(0, expectedReward, expectedFee);
        lb.settle(0);

        assertEq(usdc.balanceOf(claimantA), claimantBalBefore + expectedReward);
        assertEq(usdc.balanceOf(platformWallet), platformBalBefore + expectedFee);
        assertEq(usdc.balanceOf(address(lb)), totalDeposit - uint256(BONUS));
    }

    function test_Settle_NoBonus_FullFlow() public {
        _createTrackingListing();
        vm.prank(claimantA);
        lb.claim(LINK_ID);
        vm.prank(claimantA);
        lb.confirm(0, "done", "");

        uint256 claimantBalBefore = usdc.balanceOf(claimantA);
        vm.prank(publisher);
        lb.settle(0);
        assertEq(usdc.balanceOf(claimantA), claimantBalBefore);
    }

    function test_ListingCompletion_AfterFullClaims() public {
        uint256 totalDeposit = uint256(BONUS) * MAX_CLAIMS;
        vm.startPrank(publisher);
        usdc.approve(address(lb), totalDeposit);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, BONUS, MAX_CLAIMS);
        vm.stopPrank();

        address[3] memory claimants = [claimantA, claimantB, stranger];
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(claimants[i]);
            lb.claim(LINK_ID);
            vm.prank(claimants[i]);
            lb.confirm(i, "ok", "");
        }

        vm.startPrank(publisher);
        lb.settle(0);
        lb.settle(1);
        lb.settle(2);
        vm.stopPrank();

        (,,,,,,,,, bool completed,,,,) = lb.listings(LINK_ID);
        assertTrue(completed);
    }

    // ════════════════════════════════════════════════════════════
    // 2. 访问控制
    // ════════════════════════════════════════════════════════════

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
        test_Settle_FullFlow();
        vm.prank(publisher);
        vm.expectRevert("not confirmed");
        lb.settle(0);
    }

    function test_CannotRejectTwice() public {
        _createAndConfirm();
        vm.prank(publisher);
        lb.rejectClaim(0);
        vm.prank(publisher);
        vm.expectRevert("not pending or confirmed");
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

    // ════════════════════════════════════════════════════════════
    // 3. 输入验证
    // ════════════════════════════════════════════════════════════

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

    function test_ConfirmNoEvidence() public {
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

    // ════════════════════════════════════════════════════════════
    // 4. 资金安全
    // ════════════════════════════════════════════════════════════

    function test_RejectClaim_Refund() public {
        _createAndConfirm();

        uint256 pubBalBefore = usdc.balanceOf(publisher);
        uint256 tvlBefore = lb.totalValueLocked();

        vm.prank(publisher);
        lb.rejectClaim(0);

        assertEq(usdc.balanceOf(publisher), pubBalBefore + uint256(BONUS));
        assertEq(lb.totalValueLocked(), tvlBefore - uint256(BONUS));
    }

    function test_RejectClaim_NoBonus_NoTransfer() public {
        _createAndClaim();
        vm.prank(claimantA);
        lb.confirm(0, "done", "");

        uint256 balBefore = usdc.balanceOf(publisher);
        vm.prank(publisher);
        lb.rejectClaim(0);
        assertEq(usdc.balanceOf(publisher), balBefore);
    }

    function test_Cancel_Refund() public {
        uint256 totalDeposit = uint256(BONUS) * MAX_CLAIMS;
        vm.startPrank(publisher);
        usdc.approve(address(lb), totalDeposit);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, BONUS, MAX_CLAIMS);
        vm.stopPrank();

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        uint256 balBefore = usdc.balanceOf(publisher);
        uint256 tvlBefore = lb.totalValueLocked();

        vm.prank(claimantA);
        lb.cancel(0);

        assertEq(usdc.balanceOf(publisher), balBefore + uint256(BONUS));
        assertEq(lb.totalValueLocked(), tvlBefore - uint256(BONUS));
    }

    function test_MaxTVL_Enforced() public {
        usdc.mint(publisher, 20_000 * ONE_USDC);
        uint256 hugeBonus = 11_000 * ONE_USDC;

        vm.startPrank(publisher);
        usdc.approve(address(lb), hugeBonus * 2);
        vm.expectRevert("exceeds MAX_TVL");
        lb.createListing("big-link", "big", "", "https://x.com", int256(hugeBonus), 1);
        vm.stopPrank();
    }

    function test_Settle_Fee() public {
        test_Settle_FullFlow();
        uint256 expectedFee = uint256(BONUS) * 500 / 10000;
        assertGe(usdc.balanceOf(platformWallet), expectedFee);
    }

    function test_Reject_Then_CreateSameLinkId() public {
        _createAndConfirm();
        vm.prank(publisher);
        lb.rejectClaim(0);

        vm.prank(publisher);
        vm.expectRevert("linkId exists");
        lb.createListing(LINK_ID, "new", "", "https://new.com", 0, 1);
    }

    // ════════════════════════════════════════════════════════════
    // 5. [v12] rejectClaim 支持 Pending
    // ════════════════════════════════════════════════════════════

    function test_Reject_Pending_Claim() public {
        _createWithBonus();

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        uint256 balBefore = usdc.balanceOf(publisher);
        uint256 tvlBefore = lb.totalValueLocked();
        (,,,,,, uint256 claimedBefore,,,,,,,) = lb.listings(LINK_ID);
        assertEq(claimedBefore, 1);

        vm.prank(publisher);
        lb.rejectClaim(0);

        // 退款到 publisher
        assertEq(usdc.balanceOf(publisher), balBefore + uint256(BONUS));
        assertEq(lb.totalValueLocked(), tvlBefore - uint256(BONUS));

        // claimedCount 减少
        (,,,,,, uint256 claimedAfter,,,,,,,) = lb.listings(LINK_ID);
        assertEq(claimedAfter, 0);

        // cancelledCount 增加
        (,,,,,,,, uint256 cancelledAfter,,,,,) = lb.listings(LINK_ID);
        assertEq(cancelledAfter, 1);

        // hasClaimed 被清除 → 同一人可以再次领取
        vm.prank(claimantA);
        lb.claim(LINK_ID);
        (,,,,,, uint256 claimedReclaim,,,,,,,) = lb.listings(LINK_ID);
        assertEq(claimedReclaim, 1);
    }

    function test_Reject_Pending_NoBonus() public {
        _createTrackingListing();

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        uint256 balBefore = usdc.balanceOf(publisher);

        vm.prank(publisher);
        lb.rejectClaim(0);

        // 无 bonus，不退款
        assertEq(usdc.balanceOf(publisher), balBefore);
    }

    function test_Reject_Pending_StrangerFail() public {
        _createTrackingListing();

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        vm.prank(stranger);
        vm.expectRevert("not the creator");
        lb.rejectClaim(0);
    }

    function test_Reject_Pending_CannotRejectCancelled() public {
        _createTrackingListing();

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        vm.prank(claimantA);
        lb.cancel(0);

        vm.prank(publisher);
        vm.expectRevert("not pending or confirmed");
        lb.rejectClaim(0);
    }

    // ════════════════════════════════════════════════════════════
    // 6. 置顶功能
    // ════════════════════════════════════════════════════════════

    function test_BoostListing() public {
        _createTrackingListing();

        uint256 cost = lb.boostPricePerDay() * 3;
        vm.startPrank(publisher);
        usdc.approve(address(lb), cost);
        lb.boostListing(LINK_ID, 3);
        vm.stopPrank();

        (,,,,,,,,,, uint256 boostedUntil,,,) = lb.listings(LINK_ID);
        assertEq(boostedUntil, block.timestamp + 3 days);
        assertGt(lb.boostRevenue(), 0);
    }

    function test_Boost_Extend() public {
        _createTrackingListing();

        uint256 cost = lb.boostPricePerDay() * 3;
        vm.startPrank(publisher);
        usdc.approve(address(lb), cost * 2);
        lb.boostListing(LINK_ID, 3);

        (,,,,,,,,,, uint256 firstUntil,,,) = lb.listings(LINK_ID);
        assertEq(firstUntil, block.timestamp + 3 days);

        lb.boostListing(LINK_ID, 3);
        (,,,,,,,,,, uint256 secondUntil,,,) = lb.listings(LINK_ID);
        assertEq(secondUntil, firstUntil + 3 days);
        vm.stopPrank();
    }

    function test_Boost_OnlyCreator() public {
        _createTrackingListing();
        vm.prank(stranger);
        vm.expectRevert("not the creator");
        lb.boostListing(LINK_ID, 1);
    }

    // ════════════════════════════════════════════════════════════
    // 6. Owner 权限
    // ════════════════════════════════════════════════════════════

    function test_SetPlatformFee() public {
        uint256 oldFee = lb.platformFee();
        lb.setPlatformFee(700);
        assertEq(lb.platformFee(), 700);
        assertEq(oldFee, 500);
    }

    function test_SetPlatformFee_Max() public {
        vm.expectRevert("fee exceeds max");
        lb.setPlatformFee(1001);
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

        (,,,,,,,,,,, bool featured,,) = lb.listings(LINK_ID);
        assertTrue(featured);

        string[] memory featuredIds = lb.getFeaturedLinkIds();
        assertEq(featuredIds.length, 1);
        assertEq(featuredIds[0], LINK_ID);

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

    // ════════════════════════════════════════════════════════════
    // 7. [v11] P3: Listing 下架/上架
    // ════════════════════════════════════════════════════════════

    function test_DeactivateListing() public {
        _createTrackingListing();

        vm.prank(publisher);
        vm.expectEmit(true, true, true, true);
        emit ListingDeactivated(LINK_ID);
        lb.deactivateListing(LINK_ID);

        (,,,,,,,,,,,, bool deactivated,) = lb.listings(LINK_ID);
        assertTrue(deactivated);
    }

    function test_Deactivate_Then_Reactivate() public {
        _createTrackingListing();

        vm.prank(publisher);
        lb.deactivateListing(LINK_ID);

        vm.prank(publisher);
        vm.expectEmit(true, true, true, true);
        emit ListingReactivated(LINK_ID);
        lb.reactivateListing(LINK_ID);

        (,,,,,,,,,,,, bool deactivated,) = lb.listings(LINK_ID);
        assertFalse(deactivated);
    }

    function test_Deactivate_Twice_Reverts() public {
        _createTrackingListing();
        vm.prank(publisher);
        lb.deactivateListing(LINK_ID);
        vm.prank(publisher);
        vm.expectRevert("already deactivated");
        lb.deactivateListing(LINK_ID);
    }

    function test_Reactivate_NotDeactivated_Reverts() public {
        _createTrackingListing();
        vm.prank(publisher);
        vm.expectRevert("not deactivated");
        lb.reactivateListing(LINK_ID);
    }

    function test_Deactivate_OnlyCreator() public {
        _createTrackingListing();
        vm.prank(stranger);
        vm.expectRevert("not the creator");
        lb.deactivateListing(LINK_ID);
    }

    function test_Reactivate_OnlyCreator() public {
        _createTrackingListing();
        vm.prank(publisher);
        lb.deactivateListing(LINK_ID);
        vm.prank(stranger);
        vm.expectRevert("not the creator");
        lb.reactivateListing(LINK_ID);
    }

    function test_CannotClaim_WhenDeactivated() public {
        _createTrackingListing();
        vm.prank(publisher);
        lb.deactivateListing(LINK_ID);

        vm.prank(claimantA);
        vm.expectRevert("link deactivated");
        lb.claim(LINK_ID);
    }

    function test_CanClaim_AfterReactivated() public {
        _createTrackingListing();
        vm.prank(publisher);
        lb.deactivateListing(LINK_ID);
        vm.prank(publisher);
        lb.reactivateListing(LINK_ID);

        vm.prank(claimantA);
        lb.claim(LINK_ID);
    }

    // ════════════════════════════════════════════════════════════
    // 8. [v11] P4: Claim 超时过期
    // ════════════════════════════════════════════════════════════

    function test_SetClaimTimeout() public {
        _createTrackingListing();

        vm.prank(publisher);
        vm.expectEmit(true, true, true, true);
        emit ClaimTimeoutSet(LINK_ID, 7 days);
        lb.setClaimTimeout(LINK_ID, 7 days);

        (,,,,,,,,,,,,, uint256 timeout) = lb.listings(LINK_ID);
        assertEq(timeout, 7 days);
    }

    function test_SetClaimTimeout_OnlyCreator() public {
        _createTrackingListing();
        vm.prank(stranger);
        vm.expectRevert("not the creator");
        lb.setClaimTimeout(LINK_ID, 1 days);
    }

    function test_SetClaimTimeout_MaxDays() public {
        _createTrackingListing();
        vm.prank(publisher);
        vm.expectRevert("timeout too long");
        lb.setClaimTimeout(LINK_ID, 31 days);
    }

    function test_ExpireStaleClaim() public {
        _createTrackingListing();
        vm.prank(publisher);
        lb.setClaimTimeout(LINK_ID, 7 days);

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        // 快进到超时后
        vm.warp(block.timestamp + 8 days);

        uint256 pubBalBefore = usdc.balanceOf(publisher);
        vm.prank(publisher);
        vm.expectEmit(true, true, true, true);
        emit ClaimExpired(0, LINK_ID);
        lb.expireStaleClaim(0);

        // Claim 标记为 Cancelled
        (,, LinkBazaar.ClaimStatus status,, uint256 confirmedAt,,) = lb.claims(0);
        assertEq(uint8(status), uint8(LinkBazaar.ClaimStatus.Cancelled));

        // 资金退还发布者
        assertEq(usdc.balanceOf(publisher), pubBalBefore);
    }

    function test_ExpireStaleClaim_OnlyCreator() public {
        _createTrackingListing();
        vm.prank(publisher);
        lb.setClaimTimeout(LINK_ID, 7 days);

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        vm.warp(block.timestamp + 8 days);
        vm.prank(stranger);
        vm.expectRevert("not the creator");
        lb.expireStaleClaim(0);
    }

    function test_ExpireStaleClaim_NotYetExpired() public {
        _createTrackingListing();
        vm.prank(publisher);
        lb.setClaimTimeout(LINK_ID, 7 days);

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        // 还没到超时
        vm.warp(block.timestamp + 3 days);
        vm.prank(publisher);
        vm.expectRevert("not yet expired");
        lb.expireStaleClaim(0);
    }

    function test_ExpireStaleClaim_NoTimeoutSet() public {
        _createTrackingListing();
        vm.prank(claimantA);
        lb.claim(LINK_ID);

        vm.warp(block.timestamp + 100 days);
        vm.prank(publisher);
        vm.expectRevert("no timeout set");
        lb.expireStaleClaim(0);
    }

    function test_ExpireStaleClaim_OnlyPending() public {
        _createTrackingListing();
        vm.prank(publisher);
        lb.setClaimTimeout(LINK_ID, 1 days);

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        // 先确认（状态变成 Confirmed）
        vm.prank(claimantA);
        lb.confirm(0, "done", "");

        vm.warp(block.timestamp + 2 days);
        vm.prank(publisher);
        vm.expectRevert("not pending");
        lb.expireStaleClaim(0);
    }

    function test_ExpireStaleClaim_WithBonus_Refund() public {
        _createWithBonus();
        vm.prank(publisher);
        lb.setClaimTimeout(LINK_ID, 7 days);

        vm.prank(claimantA);
        lb.claim(LINK_ID);

        vm.warp(block.timestamp + 8 days);

        uint256 pubBalBefore = usdc.balanceOf(publisher);
        vm.prank(publisher);
        lb.expireStaleClaim(0);

        // 有返利：过期退回发布者
        assertEq(usdc.balanceOf(publisher), pubBalBefore + uint256(BONUS));
    }

    function test_ExpireStaleClaim_UpdatesCompletion() public {
        // maxClaims=3, 创建+领走2个并过期1个，检查 completion
        uint256 totalDeposit = uint256(BONUS) * MAX_CLAIMS;
        vm.startPrank(publisher);
        usdc.approve(address(lb), totalDeposit);
        lb.createListing(LINK_ID, TITLE, DESC, ACTUAL_LINK, BONUS, 2);
        lb.setClaimTimeout(LINK_ID, 1 days);
        vm.stopPrank();

        vm.prank(claimantA);
        lb.claim(LINK_ID);
        vm.prank(claimantA);
        lb.confirm(0, "ok", "");

        vm.prank(claimantB);
        lb.claim(LINK_ID);

        vm.warp(block.timestamp + 2 days);

        // 先结算已确认的 claim
        vm.prank(publisher);
        lb.settle(0);

        // 再过期待第二个 claim
        vm.prank(publisher);
        lb.expireStaleClaim(1);

        // settled(1) + cancelled(1) = 2 = maxClaims(2) → completed
        (,,,,,,,,, bool completed,,,,) = lb.listings(LINK_ID);
        assertTrue(completed);
    }

    // ════════════════════════════════════════════════════════════
    // 辅助方法
    // ════════════════════════════════════════════════════════════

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
