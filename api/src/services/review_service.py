from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.models import Link, LinkClaim, Review, User


class ReviewService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create_review(self, from_user_id: UUID, to_user_id: UUID,
                            claim_id: UUID, rating: int, content: str | None,
                            role: str) -> Review:
        # Check claim exists and is settled
        result = await self.db.execute(
            select(LinkClaim).where(
                LinkClaim.id == claim_id,
                LinkClaim.status == "settled",
            )
        )
        claim = result.scalar_one_or_none()
        if not claim:
            raise ValueError("Claim not found or not yet settled")

        # Check user is involved in the claim
        if claim.consumer_id != from_user_id and claim.consumer_id != to_user_id:
            raise ValueError("You are not involved in this transaction")

        # Check not already reviewed
        existing = await self.db.execute(
            select(Review).where(
                Review.from_user_id == from_user_id,
                Review.claim_id == claim_id,
            )
        )
        if existing.scalar_one_or_none():
            raise ValueError("You have already reviewed this transaction")

        review = Review(
            from_user_id=from_user_id,
            to_user_id=to_user_id,
            claim_id=claim_id,
            rating=rating,
            content=content,
            role=role,
        )
        self.db.add(review)

        # Recalculate target user's reputation
        await self._recalc_reputation(to_user_id)
        await self.db.flush()
        return review

    async def _recalc_reputation(self, user_id: UUID):
        """Recalculate reputation score for a user based on reviews"""
        result = await self.db.execute(
            select(func.avg(Review.rating)).where(Review.to_user_id == user_id)
        )
        avg_rating = result.scalar()

        result2 = await self.db.execute(
            select(User).where(User.id == user_id)
        )
        user = result2.scalar_one_or_none()
        if user and avg_rating is not None:
            user.reputation_score = round(avg_rating, 2)

    async def get_reviews(self, user_id: UUID,
                          page=1, limit=20) -> tuple[list[Review], int]:
        query = (select(Review)
                 .where(Review.to_user_id == user_id)
                 .order_by(Review.created_at.desc()))

        count_q = select(func.count()).select_from(query.subquery())
        total_result = await self.db.execute(count_q)
        total = total_result.scalar() or 0

        offset = (page - 1) * limit
        query = query.offset(offset).limit(limit)
        result = await self.db.execute(query)
        return result.scalars().all(), total
