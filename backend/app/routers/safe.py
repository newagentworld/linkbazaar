"""FastAPI router: Safe transaction building (admin functions).

Usage:
    POST /api/safe/build-tx
    { "function_name": "setPlatformFee", "args": [50] }
    → { "typed_data": {...}, "exec_args": [...], "nonce": 0 }
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.models import User
from app.safe import SafeTxBuilder, SAFE_ADDRESS

router = APIRouter()


class BuildTxRequest(BaseModel):
    function_name: str = Field(
        ...,
        description="Admin function name (e.g. 'setPlatformFee', 'pause', 'withdrawBoostRevenue')",
    )
    args: list = Field(
        ..., description="Function arguments as JSON. uint256 → number, address → string, bool → bool"
    )


class BuildTxResponse(BaseModel):
    typed_data: dict = Field(
        ...,
        description="EIP-712 typed data for signTypedData_v4",
    )
    exec_args: list = Field(
        ...,
        description="Arguments to Safe.execTransaction (last slot = '0x', replace with signature)",
    )
    nonce: int = Field(..., description="Safe nonce used for this tx")


# Only the Safe owner wallet can build admin txs
SAFE_OWNER_ADDRESS = "0xE938fC5ce47f0F8fFC753D69FA3C4b6806a68d73"


@router.post("/safe/build-tx", response_model=BuildTxResponse)
def build_safe_tx(
    body: BuildTxRequest,
    current_user: User = Depends(get_current_user),
):
    """Build a Safe multi-sig transaction for an admin function.

    Only the Safe owner (0xE938fC...) can call this.
    """
    # Auth: only Safe owner
    if current_user.wallet_address.lower() != SAFE_OWNER_ADDRESS.lower():
        raise HTTPException(status_code=403, detail="Only the Safe owner can build admin transactions")

    try:
        builder = SafeTxBuilder()
        result = builder.build_tx(body.function_name, body.args)
        return BuildTxResponse(**result)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except ConnectionError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Safe tx build failed: {str(e)}")
