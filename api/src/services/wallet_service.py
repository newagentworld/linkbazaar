from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.models import Wallet, WalletTransaction, Withdrawal


class WalletService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_wallet(self, user_id: UUID) -> Wallet | None:
        result = await self.db.execute(
            select(Wallet).where(Wallet.user_id == user_id)
        )
        return result.scalar_one_or_none()

    async def deposit(self, user_id: UUID, amount: float) -> Wallet:
        wallet = await self.get_wallet(user_id)
        if not wallet:
            raise ValueError("Wallet not found")

        amt = Decimal(str(amount))
        before = wallet.balance

        wallet.balance += amt

        tx = WalletTransaction(
            wallet_id=wallet.id,
            type="deposit",
            amount=amt,
            balance_before=before,
            balance_after=wallet.balance,
            description=f"Deposit {amount}",
        )
        self.db.add(tx)
        await self.db.flush()
        return wallet

    async def withdraw(self, user_id: UUID, amount: float,
                       method: str, account_info: str) -> Withdrawal:
        wallet = await self.get_wallet(user_id)
        if not wallet:
            raise ValueError("Wallet not found")

        amt = Decimal(str(amount))
        fee_rate = Decimal(str(settings.withdrawal_fee_rate))
        fee_fixed = Decimal(str(settings.withdrawal_fee_fixed))
        fee = (amt * fee_rate + fee_fixed).quantize(Decimal("0.01"))
        net = (amt - fee).quantize(Decimal("0.01"))

        if amt < Decimal(str(settings.min_withdrawal)):
            raise ValueError(f"Minimum withdrawal is ${settings.min_withdrawal}")
        if amt > Decimal(str(settings.max_withdrawal)):
            raise ValueError(f"Maximum withdrawal is ${settings.max_withdrawal}")
        if wallet.balance < amt:
            raise ValueError("Insufficient balance")
        if net <= 0:
            raise ValueError("Amount too small after fees")

        wallet.balance -= amt

        tx = WalletTransaction(
            wallet_id=wallet.id,
            type="withdrawal",
            amount=amt,
            balance_before=wallet.balance + amt,
            balance_after=wallet.balance,
            description=f"Withdrawal request: {method}",
        )
        self.db.add(tx)

        wd = Withdrawal(
            user_id=user_id,
            amount=amt,
            fee=fee,
            net_amount=net,
            method=method,
            account_info=account_info,
        )
        self.db.add(wd)
        await self.db.flush()
        return wd

    async def get_transactions(self, user_id: UUID,
                               page=1, limit=20) -> tuple[list[WalletTransaction], int]:
        wallet = await self.get_wallet(user_id)
        if not wallet:
            return [], 0

        query = (select(WalletTransaction)
                 .where(WalletTransaction.wallet_id == wallet.id)
                 .order_by(WalletTransaction.created_at.desc()))

        count_q = select(func.count()).select_from(query.subquery())
        total_result = await self.db.execute(count_q)
        total = total_result.scalar() or 0

        offset = (page - 1) * limit
        query = query.offset(offset).limit(limit)
        result = await self.db.execute(query)
        return result.scalars().all(), total
