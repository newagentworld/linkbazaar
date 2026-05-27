// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract LinkBazaarPayment is Ownable, ReentrancyGuard {
    IERC20 public immutable usdc;
    address public platformWallet;
    uint256 public platformFee = 500; // 5%
    uint256 public constant MAX_FEE = 1000;
    uint256 public constant FEE_DENOMINATOR = 10000;

    enum PaymentStatus { Deposited, Settled, Rejected }

    struct Payment {
        address advertiser;
        address publisher;
        uint256 amount;
        PaymentStatus status;
    }

    mapping(string => Payment) public payments;
    uint256 public accumulatedFees;

    event PaymentDeposited(string offerId, address indexed advertiser, address indexed publisher, uint256 amount);
    event PaymentSettled(string offerId, address indexed publisher, uint256 amount, uint256 fee);
    event PaymentRejected(string offerId, address indexed advertiser, uint256 amount);
    event FeeWithdrawn(address indexed to, uint256 amount);
    event PlatformWalletUpdated(address indexed oldWallet, address indexed newWallet);
    event PlatformFeeUpdated(uint256 oldFee, uint256 newFee);

    constructor(address _usdc, address _platformWallet, address _owner) Ownable(_owner) {
        require(_usdc != address(0), "invalid USDC");
        require(_platformWallet != address(0), "invalid platform wallet");
        usdc = IERC20(_usdc);
        platformWallet = _platformWallet;
    }

    function depositPayment(string calldata offerId, address publisher, uint256 amount) external nonReentrant {
        require(amount > 0, "amount must be > 0");
        require(payments[offerId].amount == 0, "offerId already exists");
        require(usdc.transferFrom(msg.sender, address(this), amount), "USDC transfer failed");
        payments[offerId] = Payment({advertiser: msg.sender, publisher: publisher, amount: amount, status: PaymentStatus.Deposited});
        emit PaymentDeposited(offerId, msg.sender, publisher, amount);
    }

    function settlePayment(string calldata offerId) external nonReentrant {
        Payment storage payment = payments[offerId];
        require(payment.status == PaymentStatus.Deposited, "not deposited");
        require(msg.sender == payment.advertiser, "only advertiser");
        payment.status = PaymentStatus.Settled;
        uint256 fee = (payment.amount * platformFee) / FEE_DENOMINATOR;
        uint256 publisherAmount = payment.amount - fee;
        accumulatedFees += fee;
        require(usdc.transfer(payment.publisher, publisherAmount), "transfer to publisher failed");
        emit PaymentSettled(offerId, payment.publisher, publisherAmount, fee);
    }

    function rejectPayment(string calldata offerId) external nonReentrant {
        Payment storage payment = payments[offerId];
        require(payment.status == PaymentStatus.Deposited, "not deposited");
        require(msg.sender == payment.advertiser, "only advertiser");
        payment.status = PaymentStatus.Rejected;
        require(usdc.transfer(payment.advertiser, payment.amount), "transfer to advertiser failed");
        emit PaymentRejected(offerId, payment.advertiser, payment.amount);
    }

    function withdrawFees() external nonReentrant {
        require(msg.sender == platformWallet, "only platform wallet");
        uint256 amount = accumulatedFees;
        accumulatedFees = 0;
        require(usdc.transfer(msg.sender, amount), "transfer failed");
        emit FeeWithdrawn(msg.sender, amount);
    }

    function updatePlatformWallet(address _newWallet) external onlyOwner {
        require(_newWallet != address(0), "invalid address");
        emit PlatformWalletUpdated(platformWallet, _newWallet);
        platformWallet = _newWallet;
    }

    function updatePlatformFee(uint256 _newFee) external onlyOwner {
        require(_newFee <= MAX_FEE, "fee exceeds max");
        emit PlatformFeeUpdated(platformFee, _newFee);
        platformFee = _newFee;
    }
}
