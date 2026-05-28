"""Safe (Gnosis Safe) transaction builder for LinkBazaar.

Builds Safe multi-sig transactions for admin (onlyOwner) operations on the
LinkBazaar contract. The frontend signs the EIP-712 typed data, then calls
Safe.execTransaction().

Usage:
    builder = SafeTxBuilder()
    result = builder.build_tx("setPlatformFee", [50])
    # result["typed_data"] → frontend signs with signTypedData_v4
    # result["exec_args"]  → frontend passes to Safe.execTransaction()
"""

from web3 import Web3
from app.config import Settings

settings = Settings()

# ── Safe (Base mainnet) ─────────────────────────────────────────────────────
SAFE_ADDRESS = "0xB5A4955A5f5d2468cB33839C4D96e062dCDbc099"

# ── LinkBazaar contract: onlyOwner (admin) functions ─────────────────────────
# These require msg.sender == owner(). After ownership transfer to Safe,
# they can only be executed through Safe.execTransaction().
ADMIN_ABI = [
    # pause() / unpause
    {
        "type": "function",
        "name": "pause",
        "inputs": [],
        "outputs": [],
        "stateMutability": "nonpayable",
    },
    {
        "type": "function",
        "name": "unpause",
        "inputs": [],
        "outputs": [],
        "stateMutability": "nonpayable",
    },
    # setPlatformFee(uint256 newFee)
    {
        "type": "function",
        "name": "setPlatformFee",
        "inputs": [{"name": "newFee", "type": "uint256", "internalType": "uint256"}],
        "outputs": [],
        "stateMutability": "nonpayable",
    },
    # setPlatformWallet(address newWallet)
    {
        "type": "function",
        "name": "setPlatformWallet",
        "inputs": [{"name": "newWallet", "type": "address", "internalType": "address"}],
        "outputs": [],
        "stateMutability": "nonpayable",
    },
    # setBoostPrice(uint256 newPrice)
    {
        "type": "function",
        "name": "setBoostPrice",
        "inputs": [{"name": "newPrice", "type": "uint256", "internalType": "uint256"}],
        "outputs": [],
        "stateMutability": "nonpayable",
    },
    # setFeatured(string linkId, bool featured)
    {
        "type": "function",
        "name": "setFeatured",
        "inputs": [
            {"name": "linkId", "type": "string", "internalType": "string"},
            {"name": "featured", "type": "bool", "internalType": "bool"},
        ],
        "outputs": [],
        "stateMutability": "nonpayable",
    },
    # withdrawBoostRevenue()
    {
        "type": "function",
        "name": "withdrawBoostRevenue",
        "inputs": [],
        "outputs": [],
        "stateMutability": "nonpayable",
    },
    # transferOwnership(address newOwner) — from Ownable
    {
        "type": "function",
        "name": "transferOwnership",
        "inputs": [{"name": "newOwner", "type": "address", "internalType": "address"}],
        "outputs": [],
        "stateMutability": "nonpayable",
    },
    # renounceOwnership() — from Ownable
    {
        "type": "function",
        "name": "renounceOwnership",
        "inputs": [],
        "outputs": [],
        "stateMutability": "nonpayable",
    },
]

# Minimal Safe ABI (read nonce)
SAFE_NONCE_ABI = [
    {
        "inputs": [],
        "name": "nonce",
        "outputs": [{"type": "uint256", "name": ""}],
        "stateMutability": "view",
        "type": "function",
    },
]


class SafeTxBuilder:
    """Builds Safe transaction data structures for EIP-712 signing."""

    def __init__(self, rpc_url: str | None = None):
        self.w3 = Web3(Web3.HTTPProvider(rpc_url or settings.rpc_url))
        if not self.w3.is_connected():
            raise ConnectionError(
                f"Cannot connect to RPC: {rpc_url or settings.rpc_url}"
            )
        self.safe_address = Web3.to_checksum_address(SAFE_ADDRESS)
        self.chain_id = self.w3.eth.chain_id
        self.safe_contract = self.w3.eth.contract(
            address=self.safe_address, abi=SAFE_NONCE_ABI
        )

    # ── Public API ─────────────────────────────────────────────────────

    def build_tx(
        self,
        function_name: str,
        args: list,
        value: int = 0,
        operation: int = 0,
        safe_tx_gas: int = 0,
        base_gas: int = 0,
        gas_price: int = 0,
        gas_token: str = "0x0000000000000000000000000000000000000000",
        refund_receiver: str = "0x0000000000000000000000000000000000000000",
    ) -> dict:
        """Build a Safe transaction, returning typed data + exec args.

        Returns:
            {
                "typed_data": { ... },   # EIP-712 for frontend signTypedData
                "exec_args": [...],       # for Safe.execTransaction (signature slot = "0x")
                "nonce": int,
            }
        """
        target_address = Web3.to_checksum_address(settings.contract_address)
        data = self._encode_call(function_name, args)
        nonce = self._get_nonce()

        safe_tx = {
            "to": target_address,
            "value": str(value),
            "data": data,
            "operation": operation,
            "safeTxGas": str(safe_tx_gas),
            "baseGas": str(base_gas),
            "gasPrice": str(gas_price),
            "gasToken": gas_token,
            "refundReceiver": refund_receiver,
            "nonce": str(nonce),
        }

        typed_data = {
            "domain": {
                "chainId": self.chain_id,
                "verifyingContract": self.safe_address,
            },
            "types": {
                "EIP712Domain": [
                    {"name": "chainId", "type": "uint256"},
                    {"name": "verifyingContract", "type": "address"},
                ],
                "SafeTx": [
                    {"name": "to", "type": "address"},
                    {"name": "value", "type": "uint256"},
                    {"name": "data", "type": "bytes"},
                    {"name": "operation", "type": "uint8"},
                    {"name": "safeTxGas", "type": "uint256"},
                    {"name": "baseGas", "type": "uint256"},
                    {"name": "gasPrice", "type": "uint256"},
                    {"name": "gasToken", "type": "address"},
                    {"name": "refundReceiver", "type": "address"},
                    {"name": "nonce", "type": "uint256"},
                ],
            },
            "primaryType": "SafeTx",
            "message": dict(safe_tx),
        }

        exec_args = [
            Web3.to_checksum_address(safe_tx["to"]),
            value,
            data,
            operation,
            safe_tx_gas,
            base_gas,
            gas_price,
            gas_token,
            refund_receiver,
            "0x",  # signature placeholder (replaced after signing)
        ]

        return {
            "typed_data": typed_data,
            "exec_args": exec_args,
            "nonce": nonce,
        }

    # ── Internals ─────────────────────────────────────────────────────

    def _encode_call(self, fn_name: str, args: list) -> str:
        """ABI-encode a LinkBazaar admin function call."""
        func_abi = None
        for item in ADMIN_ABI:
            if item.get("name") == fn_name:
                func_abi = item
                break
        if not func_abi:
            raise ValueError(
                f"Function '{fn_name}' not available. "
                f"Supported admin functions: {[a['name'] for a in ADMIN_ABI]}"
            )

        contract = self.w3.eth.contract(
            address=Web3.to_checksum_address(settings.contract_address),
            abi=[func_abi],
        )
        fn = getattr(contract.functions, fn_name)
        return fn(*args)._encode_transaction_data()

    def _get_nonce(self) -> int:
        """Read current Safe nonce from the chain."""
        return self.safe_contract.functions.nonce().call()
