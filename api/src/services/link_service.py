from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.models import Category, Link, LinkClaim, Wallet, WalletTransaction
from src.schemas import LinkCreate, LinkUpdate


class LinkService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, req: LinkCreate, publisher_id: UUID) -> Link:
        extra = Decimal(str(req.extra_bonus))
        max_c = req.max_claims

        # Validate & lock funds
        if extra > 0:
            total_lock = extra * int(max_c)
            wallet_result = await self.db.execute(
                select(Wallet).where(Wallet.user_id == publisher_id)
            )
            wallet = wallet_result.scalar_one_or_none()
            if not wallet or wallet.balance < total_lock:
                raise ValueError(
                    f"Insufficient balance. Need ${total_lock} to lock "
                    f"${extra} × {max_c} claims"
                )

            wallet.balance -= total_lock
            wallet.locked_balance += total_lock

            tx = WalletTransaction(
                wallet_id=wallet.id,
                type="bonus_lock",
                amount=total_lock,
                balance_before=wallet.balance + total_lock,
                balance_after=wallet.balance,
                description=(
                    f"Lock ${extra} × {max_c} claims for new link"
                ),
            )
            self.db.add(tx)

        link = Link(
            publisher_id=publisher_id,
            category_id=req.category_id,
            title=req.title,
            description=req.description,
            url=req.url,
            platform_name=req.platform_name,
            base_reward_desc=req.base_reward_desc,
            extra_bonus=extra,
            extra_bonus_currency=req.extra_bonus_currency,
            extra_bonus_desc=req.extra_bonus_desc,
            max_claims=max_c,
            expires_at=req.expires_at,
        )
        self.db.add(link)
        await self.db.flush()
        return link

    async def update(self, link_id: UUID, user_id: UUID, req: LinkUpdate) -> Link:
        link = await self._get_owned_link(link_id, user_id)
        if not link:
            raise ValueError("Link not found or not owned by you")

        update_data = req.model_dump(exclude_unset=True)
        update_data.pop("extra_bonus", None)

        for key, value in update_data.items():
            setattr(link, key, value)
        await self.db.flush()
        return link

    async def update_extra_bonus(self, link_id: UUID, user_id: UUID,
                                 new_extra: Decimal) -> Link:
        link = await self._get_owned_link(link_id, user_id)
        if not link:
            raise ValueError("Link not found or not owned by you")

        old_extra = link.extra_bonus
        max_c = link.max_claims

        # Total locked amount = abs(extra_bonus) × max_claims
        old_total = abs(old_extra) * int(max_c)
        new_total = abs(new_extra) * int(max_c)
        diff = new_total - old_total

        if diff > 0:
            # Need to lock more
            wallet_result = await self.db.execute(
                select(Wallet).where(Wallet.user_id == user_id)
            )
            wallet = wallet_result.scalar_one_or_none()
            if not wallet or wallet.balance < diff:
                raise ValueError("Insufficient balance")

            wallet.balance -= diff
            wallet.locked_balance += diff
            tx = WalletTransaction(
                wallet_id=wallet.id,
                type="bonus_lock",
                amount=diff,
                balance_before=wallet.balance + diff,
                balance_after=wallet.balance,
                description=(
                    f"Increase locked amount for link {link_id} "
                    f"(${old_total} → ${new_total})"
                ),
            )
            self.db.add(tx)

        elif diff < 0:
            # Refund excess — only if no pending/confirmed claims
            pending = await self.db.execute(
                select(LinkClaim).where(
                    LinkClaim.link_id == link_id,
                    LinkClaim.status.in_(["pending", "confirmed"]),
                )
            )
            if pending.scalar_one_or_none():
                raise ValueError(
                    "Cannot reduce locked amount while there are active claims"
                )

            refund = abs(diff)
            wallet_result = await self.db.execute(
                select(Wallet).where(Wallet.user_id == user_id)
            )
            wallet = wallet_result.scalar_one_or_none()
            wallet.locked_balance -= refund
            wallet.balance += refund

            tx = WalletTransaction(
                wallet_id=wallet.id,
                type="bonus_refund",
                amount=refund,
                balance_before=wallet.balance - refund,
                balance_after=wallet.balance,
                description=(
                    f"Decrease locked amount for link {link_id} "
                    f"(${old_total} → ${new_total})"
                ),
            )
            self.db.add(tx)

        link.extra_bonus = new_extra
        await self.db.flush()
        return link

    async def set_status(self, link_id: UUID, user_id: UUID,
                         status: str) -> Link:
        link = await self._get_owned_link(link_id, user_id)
        if not link:
            raise ValueError("Link not found or not owned by you")

        old_status = link.status

        if status == "removed" and old_status not in ("removed", "completed"):
            # Cancel all pending claims
            pending_result = await self.db.execute(
                select(LinkClaim).where(
                    LinkClaim.link_id == link_id,
                    LinkClaim.status == "pending",
                )
            )
            pending_claims = pending_result.scalars().all()
            for claim in pending_claims:
                claim.status = "cancelled"

            # Refund locked balance (only if no confirmed claims remain)
            confirmed = await self.db.execute(
                select(LinkClaim).where(
                    LinkClaim.link_id == link_id,
                    LinkClaim.status == "confirmed",
                )
            )
            if not confirmed.scalar_one_or_none():
                wallet_result = await self.db.execute(
                    select(Wallet).where(Wallet.user_id == user_id)
                )
                wallet = wallet_result.scalar_one_or_none()
                extra = link.extra_bonus
                if wallet and extra > 0:
                    # Refund remaining locked = extra × (max_claims - claimed_count)
                    remaining = link.max_claims - link.claimed_count
                    refund = extra * int(remaining)
                    if refund > 0:
                        wallet.locked_balance -= refund
                        wallet.balance += refund
                        tx = WalletTransaction(
                            wallet_id=wallet.id,
                            type="bonus_refund",
                            amount=refund,
                            balance_before=wallet.balance - refund,
                            balance_after=wallet.balance,
                            description=(
                                f"Refund locked bonus - link removed "
                                f"({remaining} unclaimed slots × ${extra})"
                            ),
                        )
                        self.db.add(tx)

        link.status = status
        await self.db.flush()
        return link

    async def list_links(
        self,
        category_id: UUID | None = None,
        platform_name: str | None = None,
        min_extra_bonus: float | None = None,
        publisher_id: UUID | None = None,
        is_verified: bool | None = None,
        sort_by: str = "extra_bonus",
        sort_order: str = "desc",
        page: int = 1,
        limit: int = 20,
    ) -> tuple[list[Link], int]:
        query = (
            select(Link)
            .where(Link.status.in_(["active"]))
            .options(selectinload(Link.publisher), selectinload(Link.category))
        )

        if category_id:
            query = query.where(Link.category_id == category_id)
        if platform_name:
            query = query.where(Link.platform_name.ilike(f"%{platform_name}%"))
        if min_extra_bonus is not None:
            query = query.where(Link.extra_bonus >= Decimal(str(min_extra_bonus)))
        if publisher_id:
            query = query.where(Link.publisher_id == publisher_id)
        if is_verified is not None:
            query = query.where(Link.is_verified == is_verified)

        # Count
        count_q = select(func.count()).select_from(query.subquery())
        total_result = await self.db.execute(count_q)
        total = total_result.scalar() or 0

        # Sorting
        if sort_by == "extra_bonus":
            order_col = Link.extra_bonus
        elif sort_by == "created_at":
            order_col = Link.created_at
        elif sort_by == "success_rate":
            order_col = Link.success_rate
        elif sort_by == "click_count":
            order_col = Link.click_count
        else:
            order_col = Link.extra_bonus

        if sort_order == "asc":
            query = query.order_by(Link.is_verified.desc(), order_col.asc())
        else:
            query = query.order_by(Link.is_verified.desc(), order_col.desc())

        # Pagination
        offset = (page - 1) * limit
        query = query.offset(offset).limit(limit)

        result = await self.db.execute(query)
        links = result.scalars().all()

        return links, total

    async def get_by_id(self, link_id: UUID) -> Link | None:
        result = await self.db.execute(
            select(Link).where(Link.id == link_id)
            .options(selectinload(Link.publisher), selectinload(Link.category))
        )
        return result.scalar_one_or_none()

    async def increment_click(self, link_id: UUID):
        await self.db.execute(
            update(Link)
            .where(Link.id == link_id)
            .values(click_count=Link.click_count + 1)
        )
        await self.db.flush()

    async def _get_owned_link(self, link_id: UUID, user_id: UUID) -> Link | None:
        result = await self.db.execute(
            select(Link).where(Link.id == link_id, Link.publisher_id == user_id)
            .options(selectinload(Link.publisher), selectinload(Link.category))
        )
        return result.scalar_one_or_none()

    async def get_categories(self) -> list[Category]:
        result = await self.db.execute(
            select(Category).where(Category.is_active == True).order_by(Category.sort_order)
        )
        return result.scalars().all()
