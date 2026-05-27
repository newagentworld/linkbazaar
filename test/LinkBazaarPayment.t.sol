// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/LinkBazaarPayment.sol";
import "../src/MockUSDC.sol";

contract LinkBazaarPaymentTest is Test {
    LinkBazaarPayment public payment;
    MockUSDC public usdc;

    address public advertiser = address(10);
    address public publisher = address(20);
    address public platformWallet = address(30);
    address public owner = address(40);
    address public stranger = address(50);

    string constant OFFER_ID = "offer-001";
    string constant OFFER_ID_2 = "offer-002";
    uint256 constant ONE_USDC = 1_000_000; // 6 decimals
    uint256 constant DEPOSIT_AMOUNT = 1000 * ONE_USDC;

    event PaymentDeposited(string offerId, address indexed advertiser, address indexed publisher, uint256 amount);
    event PaymentSettled(string offerId, address indexed publisher, uint256 amount, uint256 fee);
    event PaymentRejected(string offerId, address indexed advertiser, uint256 amount);
    event FeeWithdrawn(address indexed to, uint256 amount);
    event PlatformWalletUpdated(address indexed oldWallet, address indexed newWallet);
    event PlatformFeeUpdated(uint256 oldFee, uint256 newFee);

    function setUp() public {
        usdc = new MockUSDC();
        payment = new LinkBazaarPayment(address(usdc), platformWallet, owner);

        // Mint USDC to advertiser
        vm.prank(advertiser);
        usdc.mint(advertiser, 100_000 * ONE_USDC);

        // Mint USDC to owner for fee withdrawal testing
        vm.prank(owner);
        usdc.mint(owner, 100_000 * ONE_USDC);
    }

    // ════════════════════════════════════════════════════════════
    // depositPayment
    // ════════════════════════════════════════════════════════════

    function test_DepositPayment_Success() public {
        vm.prank(advertiser);
        usdc.approve(address(payment), DEPOSIT_AMOUNT);

        vm.prank(advertiser);
        vm.expectEmit(true, true, true, true);
        emit PaymentDeposited(OFFER_ID, advertiser, publisher, DEPOSIT_AMOUNT);
        payment.depositPayment(OFFER_ID, publisher, DEPOSIT_AMOUNT);

        (address adv, address pub, uint256 amt, LinkBazaarPayment.PaymentStatus status) = payment.payments(OFFER_ID);
        assertEq(adv, advertiser);
        assertEq(pub, publisher);
        assertEq(amt, DEPOSIT_AMOUNT);
        assertEq(uint8(status), uint8(LinkBazaarPayment.PaymentStatus.Deposited));

        // USDC transferred to contract
        assertEq(usdc.balanceOf(address(payment)), DEPOSIT_AMOUNT);
        assertEq(usdc.balanceOf(advertiser), 100_000 * ONE_USDC - DEPOSIT_AMOUNT);
    }

    function test_DepositPayment_DuplicateOfferId() public {
        vm.prank(advertiser);
        usdc.approve(address(payment), DEPOSIT_AMOUNT);

        vm.prank(advertiser);
        payment.depositPayment(OFFER_ID, publisher, DEPOSIT_AMOUNT);

        vm.prank(advertiser);
        usdc.approve(address(payment), DEPOSIT_AMOUNT);

        vm.prank(advertiser);
        vm.expectRevert("offerId already exists");
        payment.depositPayment(OFFER_ID, publisher, DEPOSIT_AMOUNT);
    }

    function test_DepositPayment_ZeroAmount() public {
        vm.prank(advertiser);
        usdc.approve(address(payment), 0);

        vm.prank(advertiser);
        vm.expectRevert("amount must be > 0");
        payment.depositPayment(OFFER_ID, publisher, 0);
    }

    function test_DepositPayment_WithoutApproval() public {
        // No approve call — ERC20 reverts with ERC20InsufficientAllowance custom error
        vm.prank(advertiser);
        vm.expectRevert();
        payment.depositPayment(OFFER_ID, publisher, DEPOSIT_AMOUNT);
    }

    // ════════════════════════════════════════════════════════════
    // settlePayment
    // ════════════════════════════════════════════════════════════

    function test_SettlePayment_Success() public {
        _deposit();

        uint256 expectedFee = (DEPOSIT_AMOUNT * 500) / 10000;
        uint256 expectedPublisherAmount = DEPOSIT_AMOUNT - expectedFee;

        uint256 publisherBalBefore = usdc.balanceOf(publisher);
        uint256 feeAccumulatedBefore = payment.accumulatedFees();

        vm.prank(advertiser);
        vm.expectEmit(true, true, true, true);
        emit PaymentSettled(OFFER_ID, publisher, expectedPublisherAmount, expectedFee);
        payment.settlePayment(OFFER_ID);

        // Check publisher received funds
        assertEq(usdc.balanceOf(publisher), publisherBalBefore + expectedPublisherAmount);
        // Check accumulated fees increased
        assertEq(payment.accumulatedFees(), feeAccumulatedBefore + expectedFee);
        // Check payment status
        (,,, LinkBazaarPayment.PaymentStatus status) = payment.payments(OFFER_ID);
        assertEq(uint8(status), uint8(LinkBazaarPayment.PaymentStatus.Settled));
        // Check contract still holds the fee portion
        assertEq(usdc.balanceOf(address(payment)), expectedFee);
    }

    function test_SettlePayment_NotAdvertiser() public {
        _deposit();

        vm.prank(publisher);
        vm.expectRevert("only advertiser");
        payment.settlePayment(OFFER_ID);
    }

    function test_SettlePayment_Stranger() public {
        _deposit();

        vm.prank(stranger);
        vm.expectRevert("only advertiser");
        payment.settlePayment(OFFER_ID);
    }

    function test_SettlePayment_AlreadySettled() public {
        _deposit();

        vm.prank(advertiser);
        payment.settlePayment(OFFER_ID);

        vm.prank(advertiser);
        vm.expectRevert("not deposited");
        payment.settlePayment(OFFER_ID);
    }

    function test_SettlePayment_NonexistentOffer() public {
        vm.prank(advertiser);
        vm.expectRevert("only advertiser");
        payment.settlePayment("nonexistent");
    }

    // ════════════════════════════════════════════════════════════
    // rejectPayment
    // ════════════════════════════════════════════════════════════

    function test_RejectPayment_Success() public {
        _deposit();

        uint256 advertiserBalBefore = usdc.balanceOf(advertiser);

        vm.prank(advertiser);
        vm.expectEmit(true, true, true, true);
        emit PaymentRejected(OFFER_ID, advertiser, DEPOSIT_AMOUNT);
        payment.rejectPayment(OFFER_ID);

        // Check advertiser received full refund
        assertEq(usdc.balanceOf(advertiser), advertiserBalBefore + DEPOSIT_AMOUNT);
        // Check contract has no funds
        assertEq(usdc.balanceOf(address(payment)), 0);
        // Check payment status
        (,,, LinkBazaarPayment.PaymentStatus status) = payment.payments(OFFER_ID);
        assertEq(uint8(status), uint8(LinkBazaarPayment.PaymentStatus.Rejected));
    }

    function test_RejectPayment_NotAdvertiser() public {
        _deposit();

        vm.prank(stranger);
        vm.expectRevert("only advertiser");
        payment.rejectPayment(OFFER_ID);
    }

    function test_RejectPayment_AlreadyRejected() public {
        _deposit();

        vm.prank(advertiser);
        payment.rejectPayment(OFFER_ID);

        vm.prank(advertiser);
        vm.expectRevert("not deposited");
        payment.rejectPayment(OFFER_ID);
    }

    function test_RejectPayment_AfterSettled() public {
        _deposit();

        vm.prank(advertiser);
        payment.settlePayment(OFFER_ID);

        vm.prank(advertiser);
        vm.expectRevert("not deposited");
        payment.rejectPayment(OFFER_ID);
    }

    function test_RejectPayment_NonexistentOffer() public {
        vm.prank(advertiser);
        vm.expectRevert("only advertiser");
        payment.rejectPayment("nonexistent");
    }

    // ════════════════════════════════════════════════════════════
    // withdrawFees
    // ════════════════════════════════════════════════════════════

    function test_WithdrawFees_Success() public {
        _deposit();
        vm.prank(advertiser);
        payment.settlePayment(OFFER_ID);

        uint256 fees = payment.accumulatedFees();
        assertGt(fees, 0);

        uint256 platformBalBefore = usdc.balanceOf(platformWallet);

        vm.prank(platformWallet);
        vm.expectEmit(true, true, true, true);
        emit FeeWithdrawn(platformWallet, fees);
        payment.withdrawFees();

        assertEq(usdc.balanceOf(platformWallet), platformBalBefore + fees);
        assertEq(payment.accumulatedFees(), 0);
        assertEq(usdc.balanceOf(address(payment)), 0);
    }

    function test_WithdrawFees_NotPlatformWallet() public {
        _deposit();
        vm.prank(advertiser);
        payment.settlePayment(OFFER_ID);

        vm.prank(stranger);
        vm.expectRevert("only platform wallet");
        payment.withdrawFees();
    }

    function test_WithdrawFees_ZeroFees() public {
        // No settled payments, accumulatedFees is 0
        // USDC transfer(0) returns true, so the call succeeds but transfers nothing
        uint256 platformBalBefore = usdc.balanceOf(platformWallet);

        vm.prank(platformWallet);
        vm.expectEmit(true, true, true, true);
        emit FeeWithdrawn(platformWallet, 0);
        payment.withdrawFees();

        assertEq(usdc.balanceOf(platformWallet), platformBalBefore);
        assertEq(payment.accumulatedFees(), 0);
    }

    // ════════════════════════════════════════════════════════════
    // updatePlatformWallet
    // ════════════════════════════════════════════════════════════

    function test_UpdatePlatformWallet() public {
        address newWallet = address(999);

        vm.prank(owner);
        vm.expectEmit(true, true, true, true);
        emit PlatformWalletUpdated(platformWallet, newWallet);
        payment.updatePlatformWallet(newWallet);

        assertEq(payment.platformWallet(), newWallet);
    }

    function test_UpdatePlatformWallet_ZeroAddress() public {
        vm.prank(owner);
        vm.expectRevert("invalid address");
        payment.updatePlatformWallet(address(0));
    }

    function test_UpdatePlatformWallet_OnlyOwner() public {
        vm.prank(stranger);
        vm.expectRevert();
        payment.updatePlatformWallet(address(999));
    }

    // ════════════════════════════════════════════════════════════
    // updatePlatformFee
    // ════════════════════════════════════════════════════════════

    function test_UpdatePlatformFee() public {
        uint256 oldFee = payment.platformFee();
        uint256 newFee = 700;

        vm.prank(owner);
        vm.expectEmit(true, true, true, true);
        emit PlatformFeeUpdated(oldFee, newFee);
        payment.updatePlatformFee(newFee);

        assertEq(payment.platformFee(), newFee);
    }

    function test_UpdatePlatformFee_MaxBoundary() public {
        // MAX_FEE = 1000, so 1000 should work
        vm.prank(owner);
        payment.updatePlatformFee(1000);
        assertEq(payment.platformFee(), 1000);
    }

    function test_UpdatePlatformFee_ExceedsMax() public {
        vm.prank(owner);
        vm.expectRevert("fee exceeds max");
        payment.updatePlatformFee(1001);
    }

    function test_UpdatePlatformFee_OnlyOwner() public {
        vm.prank(stranger);
        vm.expectRevert();
        payment.updatePlatformFee(600);
    }

    // ════════════════════════════════════════════════════════════
    // Integration: Settle with updated fee
    // ════════════════════════════════════════════════════════════

    function test_Settle_WithUpdatedFee() public {
        // Update fee to 10%
        vm.prank(owner);
        payment.updatePlatformFee(1000);

        _deposit();

        uint256 expectedFee = (DEPOSIT_AMOUNT * 1000) / 10000;
        uint256 expectedPublisherAmount = DEPOSIT_AMOUNT - expectedFee;

        uint256 publisherBalBefore = usdc.balanceOf(publisher);

        vm.prank(advertiser);
        payment.settlePayment(OFFER_ID);

        assertEq(usdc.balanceOf(publisher), publisherBalBefore + expectedPublisherAmount);
        assertEq(payment.accumulatedFees(), expectedFee);
    }

    // ════════════════════════════════════════════════════════════
    // Platform wallet withdrawal after wallet update
    // ════════════════════════════════════════════════════════════

    function test_WithdrawFees_AfterWalletUpdate() public {
        _deposit();
        vm.prank(advertiser);
        payment.settlePayment(OFFER_ID);

        uint256 fees = payment.accumulatedFees();

        // Update platform wallet
        address newWallet = address(999);
        vm.prank(owner);
        payment.updatePlatformWallet(newWallet);

        // Old wallet cannot withdraw
        vm.prank(platformWallet);
        vm.expectRevert("only platform wallet");
        payment.withdrawFees();

        // New wallet can withdraw
        uint256 newWalletBalBefore = usdc.balanceOf(newWallet);
        vm.prank(newWallet);
        payment.withdrawFees();
        assertEq(usdc.balanceOf(newWallet), newWalletBalBefore + fees);
    }

    // ════════════════════════════════════════════════════════════
    // 辅助方法
    // ════════════════════════════════════════════════════════════

    function _deposit() internal {
        _depositWithAmount(DEPOSIT_AMOUNT);
    }

    function _depositWithAmount(uint256 amount) internal {
        vm.prank(advertiser);
        usdc.approve(address(payment), amount);

        vm.prank(advertiser);
        payment.depositPayment(OFFER_ID, publisher, amount);
    }
}
