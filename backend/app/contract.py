from typing import Optional

from web3 import Web3
from web3.types import TxReceipt

from app.config import Settings

settings = Settings()

PAYMENT_ABI = [
    {
        "inputs": [
            {"name": "offerId", "type": "string"},
            {"name": "publisher", "type": "address"},
            {"name": "amount", "type": "uint256"},
        ],
        "name": "depositPayment",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"name": "offerId", "type": "string"}],
        "name": "settlePayment",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"name": "offerId", "type": "string"}],
        "name": "rejectPayment",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [],
        "name": "withdrawFees",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"name": "offerId", "type": "string"}],
        "name": "payments",
        "outputs": [
            {"name": "advertiser", "type": "address"},
            {"name": "publisher", "type": "address"},
            {"name": "amount", "type": "uint256"},
            {"name": "status", "type": "uint8"},
        ],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [],
        "name": "accumulatedFees",
        "outputs": [{"name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [],
        "name": "platformFee",
        "outputs": [{"name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function",
    },
]

ERC20_ABI = [
    {
        "inputs": [{"name": "account", "type": "address"}],
        "name": "balanceOf",
        "outputs": [{"name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [
            {"name": "spender", "type": "address"},
            {"name": "amount", "type": "uint256"},
        ],
        "name": "approve",
        "outputs": [{"name": "", "type": "bool"}],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [
            {"name": "owner", "type": "address"},
            {"name": "spender", "type": "address"},
        ],
        "name": "allowance",
        "outputs": [{"name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function",
    },
]


class PaymentContract:
    """Encapsulates on-chain interactions with the LinkBazaar payment contract."""

    def __init__(
        self,
        rpc_url: Optional[str] = None,
        contract_address: Optional[str] = None,
        usdc_address: Optional[str] = None,
    ):
        self.w3 = Web3(Web3.HTTPProvider(rpc_url or settings.rpc_url))
        if not self.w3.is_connected():
            raise ConnectionError(f"Unable to connect to RPC: {rpc_url or settings.rpc_url}")

        self.contract = self.w3.eth.contract(
            address=Web3.to_checksum_address(contract_address or settings.contract_address),
            abi=PAYMENT_ABI,
        )
        self.usdc_contract = self.w3.eth.contract(
            address=Web3.to_checksum_address(usdc_address or settings.usdc_address),
            abi=ERC20_ABI,
        )

    # ── Transaction helpers ──────────────────────────────────────────────────

    def _send_transaction(self, tx, private_key: str) -> str:
        """Build, sign, send, and wait for a transaction. Returns tx_hash."""
        account = self.w3.eth.account.from_key(private_key)
        tx["from"] = account.address
        tx["nonce"] = self.w3.eth.get_transaction_count(account.address)
        tx["chainId"] = self.w3.eth.chain_id

        # Gas estimation with 20% buffer
        try:
            estimated = self.w3.eth.estimate_gas(tx)
            tx["gas"] = int(estimated * 1.2)
        except Exception:
            tx["gas"] = 300_000  # fallback

        signed = self.w3.eth.account.sign_transaction(tx, private_key)
        tx_hash = self.w3.eth.send_raw_transaction(signed.raw_transaction)
        receipt: TxReceipt = self.w3.eth.wait_for_transaction_receipt(tx_hash)
        return receipt.transaction_hash.hex()

    # ── Payment operations ──────────────────────────────────────────────────

    def deposit_payment(self, offer_id: str, publisher: str, amount: int, private_key: str) -> str:
        """Call depositPayment on the contract. Returns tx_hash."""
        tx = self.contract.functions.depositPayment(
            offer_id,
            Web3.to_checksum_address(publisher),
            amount,
        ).build_transaction()
        return self._send_transaction(tx, private_key)

    def settle_payment(self, offer_id: str, private_key: str) -> str:
        """Call settlePayment on the contract. Returns tx_hash."""
        tx = self.contract.functions.settlePayment(offer_id).build_transaction()
        return self._send_transaction(tx, private_key)

    def reject_payment(self, offer_id: str, private_key: str) -> str:
        """Call rejectPayment on the contract. Returns tx_hash."""
        tx = self.contract.functions.rejectPayment(offer_id).build_transaction()
        return self._send_transaction(tx, private_key)

    def withdraw_fees(self, private_key: str) -> str:
        """Call withdrawFees on the contract. Returns tx_hash."""
        tx = self.contract.functions.withdrawFees().build_transaction()
        return self._send_transaction(tx, private_key)

    # ── Read operations ─────────────────────────────────────────────────────

    def get_payment(self, offer_id: str) -> dict:
        """Query on-chain payment info for an offer."""
        result = self.contract.functions.payments(offer_id).call()
        return {
            "advertiser": result[0],
            "publisher": result[1],
            "amount": result[2],
            "status": result[3],
        }

    def get_accumulated_fees(self) -> int:
        """Query accumulated fees on the contract."""
        return self.contract.functions.accumulatedFees().call()

    def get_platform_fee(self) -> int:
        """Query the platform fee rate."""
        return self.contract.functions.platformFee().call()

    # ── USDC helpers ────────────────────────────────────────────────────────

    def get_usdc_balance(self, address: str) -> int:
        """Query USDC balance of an address."""
        return self.usdc_contract.functions.balanceOf(
            Web3.to_checksum_address(address)
        ).call()
