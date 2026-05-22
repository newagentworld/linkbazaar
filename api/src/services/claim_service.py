from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.config import settings
from src.models import Link, LinkClaim, User, Wallet, WalletTransaction


class ClaimService:
    def __init__(self, db: AsyncSession):
        self.db = db

    # ──────────────────────────────────────────────
    #  Helper: check if all claims are resolved → complete link
    # ──────────────────────────────────────────────

    async def _try_complete_link(self, link: Link):
        """If all max_claims are resolved (settled or cancelled), mark link completed."""
        resolved = await self.db.execute(
            select(func.count()).where(
                LinkClaim.link_id == link.id,
                LinkClaim.status.in_(["settled", "cancelled"]),
            )
        )
        resolved_count = resolved.scalar() or 0
        if resolved_count >= link.max_claims:
            link.status = "completed"

    # ──────────────────────────────────────────────
    #  Create claim
    # ──────────────────────────────────────────────

    async def create_claim(self, link_id: UUID, consumer_id: UUID) -> LinkClaim:
        """使用者点击链接 → 创建认领 (pending)"""
        result = await self.db.execute(select(Link).where(Link.id == link_id))
        link = result.scalar_one_or_none()
        if not link:
            raise ValueError("Link not found")
        if link.status not in ("active",):
            raise ValueError("Link is not active")
        if link.publisher_id == consumer_id:
            raise ValueError("Cannot claim your own link")

        # Check max_claims
        if link.claimed_count >= link.max_claims:
            raise ValueError("This link has reached the maximum number of claims")

        # Check no duplicate active claim
        existing = await self.db.execute(
            select(LinkClaim).where(
                LinkClaim.link_id == link_id,
                LinkClaim.consumer_id == consumer_id,
                LinkClaim.status.in_(["pending", "confirmed"]),
            )
        )
        if existing.scalar_one_or_none():
            raise ValueError("You already have an active claim on this link")

        extra = link.extra_bonus

        if extra > 0:
            # Publisher pays: check publisher has enough locked balance
            wallet_result = await self.db.execute(
                select(Wallet).where(Wallet.user_id == link.publisher_id)
            )
            wallet = wallet_result.scalar_one_or_none()
            if not wallet or wallet.locked_balance < extra:
                raise ValueError("Publisher has insufficient locked balance for this link")
        elif extra < 0:
            # Consumer pays: lock |extra| from consumer's wallet
            pay_amount = abs(extra)
            wallet_result = await self.db.execute(
                select(Wallet).where(Wallet.user_id == consumer_id)
            )
            wallet = wallet_result.scalar_one_or_none()
            if not wallet or wallet.balance < pay_amount:
                raise ValueError(
                    f"Insufficient balance. Need ${pay_amount} to claim this link"
                )
            wallet.balance -= pay_amount
            wallet.locked_balance += pay_amount

            tx = WalletTransaction(
                wallet_id=wallet.id,
                type="payment_lock",
                amount=pay_amount,
                balance_before=wallet.balance + pay_amount,
                balance_after=wallet.balance,
                description=f"Lock payment for claiming link {link_id}",
            )
            self.db.add(tx)

        claim = LinkClaim(link_id=link_id, consumer_id=consumer_id)
        self.db.add(claim)

        # Increment click count & claimed_count
        await self.db.execute(
            update(Link)
            .where(Link.id == link_id)
            .values(
                click_count=Link.click_count + 1,
                claimed_count=Link.claimed_count + 1,
            )
        )
        await self.db.flush()

        result = await self.db.execute(
            select(LinkClaim).where(LinkClaim.id == claim.id)
            .options(
                selectinload(LinkClaim.link).selectinload(Link.publisher),
                selectinload(LinkClaim.link).selectinload(Link.category),
                selectinload(LinkClaim.consumer),
            )
        )
        return result.scalar_one()

    # ──────────────────────────────────────────────
    #  Confirm claim
    # ──────────────────────────────────────────────

    async def confirm_claim(self, claim_id: UUID, consumer_id: UUID,
                            proof_url: str | None = None,
                            note: str | None = None) -> LinkClaim:
        """使用者确认成交 (pending → confirmed)"""
        claim = await self._get_claim_by_consumer(claim_id, consumer_id)
        if not claim or claim.status != "pending":
            raise ValueError("Claim not found or not in pending status")

        claim.status = "confirmed"
        claim.confirmed_at = __import__("datetime").datetime.utcnow()
        if proof_url:
            claim.proof_url = proof_url
        if note:
            claim.consumer_note = note

        await self.db.flush()
        return await self._reload_claim(claim.id)

    # ──────────────────────────────────────────────
    #  Settle claim
    # ──────────────────────────────────────────────

    async def settle_claim(self, claim_id: UUID, publisher_id: UUID) -> LinkClaim:
        """发布者确认结算 (confirmed → settled)"""
        claim = await self._get_claim_by_publisher(claim_id, publisher_id)
        if not claim or claim.status != "confirmed":
            raise ValueError("Claim not found or not confirmed")

        await self._do_settle(claim)
        return await self._reload_claim(claim.id)

    async def auto_settle(self, claim_id: UUID) -> LinkClaim:
        """超时自动结算"""
        result = await self.db.execute(select(LinkClaim).where(LinkClaim.id == claim_id))
        claim = result.scalar_one_or_none()
        if not claim or claim.status != "confirmed":
            raise ValueError("Claim not found or not confirmed")
        await self._do_settle(claim)
        return await self._reload_claim(claim.id)

    async def _do_settle(self, claim: LinkClaim) -> LinkClaim:
        """执行结算逻辑"""
        link_result = await self.db.execute(select(Link).where(Link.id == claim.link_id))
        link = link_result.scalar_one_or_none()
        if not link:
            raise ValueError("Link not found")

        extra = link.extra_bonus
        abs_extra = abs(extra)
        fee_rate = Decimal(str(settings.platform_fee_rate))
        fee = (abs_extra * fee_rate).quantize(Decimal("0.01"))
        net = abs_extra - fee

        p_wallet_result = await self.db.execute(
            select(Wallet).where(Wallet.user_id == link.publisher_id)
        )
        p_wallet = p_wallet_result.scalar_one_or_none()

        c_wallet_result = await self.db.execute(
            select(Wallet).where(Wallet.user_id == claim.consumer_id)
        )
        c_wallet = c_wallet_result.scalar_one_or_none()

        if extra > 0:
            # Publisher → Consumer
            if p_wallet:
                p_wallet.locked_balance -= extra
                p_tx = WalletTransaction(
                    wallet_id=p_wallet.id,
                    type="bonus_release",
                    amount=extra,
                    balance_before=p_wallet.locked_balance + extra,
                    balance_after=p_wallet.locked_balance,
                    reference_type="link_claims",
                    reference_id=claim.id,
                    description=f"Settle claim {claim.id} - release locked bonus",
                )
                self.db.add(p_tx)

            if c_wallet:
                c_wallet.balance += net
                c_tx = WalletTransaction(
                    wallet_id=c_wallet.id,
                    type="referral_earning",
                    amount=net,
                    balance_before=c_wallet.balance - net,
                    balance_after=c_wallet.balance,
                    reference_type="link_claims",
                    reference_id=claim.id,
                    description=f"Extra bonus from claim {claim.id}",
                )
                self.db.add(c_tx)

                if fee > 0:
                    fee_tx = WalletTransaction(
                        wallet_id=c_wallet.id,
                        type="platform_fee",
                        amount=fee,
                        balance_before=c_wallet.balance - net,
                        balance_after=c_wallet.balance - net + fee,
                        reference_type="link_claims",
                        reference_id=claim.id,
                        description=f"Platform fee for claim {claim.id}",
                    )
                    self.db.add(fee_tx)

        elif extra < 0:
            # Consumer → Publisher
            if c_wallet:
                c_wallet.locked_balance -= abs_extra
                c_tx = WalletTransaction(
                    wallet_id=c_wallet.id,
                    type="payment_release",
                    amount=abs_extra,
                    balance_before=c_wallet.locked_balance + abs_extra,
                    balance_after=c_wallet.locked_balance,
                    reference_type="link_claims",
                    reference_id=claim.id,
                    description=f"Release locked payment for claim {claim.id}",
                )
                self.db.add(c_tx)

            if p_wallet:
                p_wallet.balance += net
                p_tx = WalletTransaction(
                    wallet_id=p_wallet.id,
                    type="referral_earning",
                    amount=net,
                    balance_before=p_wallet.balance - net,
                    balance_after=p_wallet.balance,
                    reference_type="link_claims",
                    reference_id=claim.id,
                    description=f"Payment from claim {claim.id}",
                )
                self.db.add(p_tx)

                if fee > 0:
                    fee_tx = WalletTransaction(
                        wallet_id=p_wallet.id,
                        type="platform_fee",
                        amount=fee,
                        balance_before=p_wallet.balance - net,
                        balance_after=p_wallet.balance - net + fee,
                        reference_type="link_claims",
                        reference_id=claim.id,
                        description=f"Platform fee for claim {claim.id}",
                    )
                    self.db.add(fee_tx)

        # else extra == 0: no money involved, just status change

        # Update claim
        claim.status = "settled"
        claim.extra_bonus_paid = extra
        claim.platform_fee = fee
        claim.settled_at = __import__("datetime").datetime.utcnow()

        # Update link stats
        link.conversion_count += 1
        if link.click_count > 0:
            link.success_rate = Decimal(
                str(round(link.conversion_count / link.click_count * 100, 2))
            )

        # Update publisher stats
        p_user_result = await self.db.execute(
            select(User).where(User.id == link.publisher_id)
        )
        p_user = p_user_result.scalar_one_or_none()
        if p_user:
            p_user.total_transactions += 1
            if p_user.total_transactions > 0:
                success_count = await self.db.execute(
                    select(LinkClaim).where(
                        LinkClaim.link_id.in_(
                            select(Link.id).where(Link.publisher_id == link.publisher_id)
                        ),
                        LinkClaim.status == "settled",
                    )
                )
                total = len(list(success_count.scalars().all()))
                if total > 0:
                    p_user.success_rate = Decimal(
                        str(round(total / p_user.total_transactions * 100, 2))
                    )

        # Check if link should complete
        await self._try_complete_link(link)

        await self.db.flush()
        return claim

    # ──────────────────────────────────────────────
    #  Cancel claim
    # ──────────────────────────────────────────────

    async def cancel_claim(self, claim_id: UUID, user_id: UUID) -> LinkClaim:
        """取消认领 (pending → cancelled)，带退款"""
        result = await self.db.execute(select(LinkClaim).where(LinkClaim.id == claim_id))
        claim = result.scalar_one_or_none()
        if not claim:
            raise ValueError("Claim not found")
        if claim.consumer_id != user_id:
            raise ValueError("Only the consumer can cancel this claim")
        if claim.status != "pending":
            raise ValueError("Only pending claims can be cancelled")

        await self._do_cancel(claim)
        return await self._reload_claim(claim.id)

    async def _do_cancel(self, claim: LinkClaim):
        """执行取消+退款逻辑（供 user route / scheduler 共用）"""
        link_result = await self.db.execute(select(Link).where(Link.id == claim.link_id))
        link = link_result.scalar_one_or_none()
        extra = link.extra_bonus if link else Decimal("0.00")

        if extra > 0:
            # Refund publisher's locked bonus for this slot
            w_result = await self.db.execute(
                select(Wallet).where(Wallet.user_id == link.publisher_id)
            )
            wallet = w_result.scalar_one_or_none()
            if wallet:
                wallet.locked_balance -= extra
                wallet.balance += extra
                tx = WalletTransaction(
                    wallet_id=wallet.id,
                    type="bonus_refund",
                    amount=extra,
                    balance_before=wallet.balance - extra,
                    balance_after=wallet.balance,
                    description=f"Refund locked bonus - claim cancelled {claim.id}",
                )
                self.db.add(tx)

        elif extra < 0:
            # Refund consumer's payment
            pay = abs(extra)
            w_result = await self.db.execute(
                select(Wallet).where(Wallet.user_id == claim.consumer_id)
            )
            wallet = w_result.scalar_one_or_none()
            if wallet:
                wallet.locked_balance -= pay
                wallet.balance += pay
                tx = WalletTransaction(
                    wallet_id=wallet.id,
                    type="payment_refund",
                    amount=pay,
                    balance_before=wallet.balance - pay,
                    balance_after=wallet.balance,
                    description=f"Refund payment - claim cancelled {claim.id}",
                )
                self.db.add(tx)

        claim.status = "cancelled"
        if link:
            await self._try_complete_link(link)
        await self.db.flush()

    # ──────────────────────────────────────────────
    #  Dispute claim
    # ──────────────────────────────────────────────

    async def dispute_claim(self, claim_id: UUID, user_id: UUID) -> LinkClaim:
        """发起争议 (confirmed → disputed)"""
        result = await self.db.execute(
            select(LinkClaim).where(
                LinkClaim.id == claim_id,
                LinkClaim.status == "confirmed",
            )
        )
        claim = result.scalar_one_or_none()
        if not claim:
            raise ValueError("Claim not found or not confirmed")

        if claim.consumer_id != user_id:
            link_result = await self.db.execute(
                select(Link).where(Link.id == claim.link_id, Link.publisher_id == user_id)
            )
            if not link_result.scalar_one_or_none():
                raise ValueError("You are not involved in this claim")

        claim.status = "disputed"
        await self.db.flush()
        return await self._reload_claim(claim.id)

    # ──────────────────────────────────────────────
    #  List / get
    # ──────────────────────────────────────────────

    async def get_claims_for_user(self, user_id: UUID, status: str | None = None,
                                  page=1, limit=20) -> tuple[list[LinkClaim], int]:
        query = select(LinkClaim).where(
            (LinkClaim.consumer_id == user_id) |
            (LinkClaim.link.has(Link.publisher_id == user_id))
        ).options(
            selectinload(LinkClaim.link).selectinload(Link.publisher),
            selectinload(LinkClaim.consumer),
        )
        if status:
            query = query.where(LinkClaim.status == status)
        query = query.order_by(LinkClaim.created_at.desc())

        count_q = select(func.count()).select_from(query.subquery())
        total_result = await self.db.execute(count_q)
        total = total_result.scalar() or 0

        offset = (page - 1) * limit
        query = query.offset(offset).limit(limit)
        result = await self.db.execute(query)
        return result.scalars().all(), total

    async def get_claim(self, claim_id: UUID) -> LinkClaim | None:
        result = await self.db.execute(
            select(LinkClaim).where(LinkClaim.id == claim_id)
            .options(
                selectinload(LinkClaim.link).selectinload(Link.publisher),
                selectinload(LinkClaim.consumer),
            )
        )
        return result.scalar_one_or_none()

    # ──────────────────────────────────────────────
    #  Internals
    # ──────────────────────────────────────────────

    async def _get_claim_by_consumer(self, claim_id: UUID,
                                     consumer_id: UUID) -> LinkClaim | None:
        result = await self.db.execute(
            select(LinkClaim).where(
                LinkClaim.id == claim_id,
                LinkClaim.consumer_id == consumer_id,
            )
        )
        return result.scalar_one_or_none()

    async def _get_claim_by_publisher(self, claim_id: UUID,
                                      publisher_id: UUID) -> LinkClaim | None:
        result = await self.db.execute(
            select(LinkClaim).join(Link).where(
                LinkClaim.id == claim_id,
                Link.publisher_id == publisher_id,
            )
        )
        return result.scalar_one_or_none()

    async def _reload_claim(self, claim_id: UUID) -> LinkClaim:
        result = await self.db.execute(
            select(LinkClaim).where(LinkClaim.id == claim_id)
            .options(
                selectinload(LinkClaim.link).selectinload(Link.publisher),
                selectinload(LinkClaim.link).selectinload(Link.category),
                selectinload(LinkClaim.consumer),
            )
        )
        return result.scalar_one()
