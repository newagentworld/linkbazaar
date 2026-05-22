from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import get_current_user
from src.database import get_db
from src.models import User
from src.schemas import (
    DepositRequest, WalletResponse, WalletTransactionResponse,
    WithdrawRequest,
)
from src.services.wallet_service import WalletService

router = APIRouter(prefix="/api/v1/wallet", tags=["Wallet"])


@router.get("", response_model=WalletResponse)
async def get_wallet(current_user: User = Depends(get_current_user),
                     db: AsyncSession = Depends(get_db)):
    svc = WalletService(db)
    wallet = await svc.get_wallet(current_user.id)
    if not wallet:
        raise HTTPException(status_code=404, detail="Wallet not found")
    return wallet


@router.post("/deposit", response_model=WalletResponse)
async def deposit(req: DepositRequest,
                  current_user: User = Depends(get_current_user),
                  db: AsyncSession = Depends(get_db)):
    svc = WalletService(db)
    try:
        wallet = await svc.deposit(current_user.id, req.amount)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return wallet


@router.post("/withdraw")
async def withdraw(req: WithdrawRequest,
                   current_user: User = Depends(get_current_user),
                   db: AsyncSession = Depends(get_db)):
    svc = WalletService(db)
    try:
        wd = await svc.withdraw(
            current_user.id, req.amount, req.method, req.account_info,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {
        "id": wd.id,
        "amount": wd.amount,
        "fee": wd.fee,
        "net_amount": wd.net_amount,
        "method": wd.method,
        "status": wd.status,
        "created_at": wd.created_at,
    }


@router.get("/transactions")
async def get_transactions(page: int = Query(1, ge=1), limit: int = Query(20, ge=1, le=100),
                           current_user: User = Depends(get_current_user),
                           db: AsyncSession = Depends(get_db)):
    svc = WalletService(db)
    txs, total = await svc.get_transactions(current_user.id, page, limit)
    from math import ceil
    return {
        "items": txs,
        "total": total,
        "page": page,
        "limit": limit,
        "pages": max(1, ceil(total / limit)),
    }
