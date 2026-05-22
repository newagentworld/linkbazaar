from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import get_current_user
from src.database import get_db
from src.models import User
from src.schemas import ReviewCreate, ReviewResponse
from src.services.review_service import ReviewService

router = APIRouter(prefix="/api/v1/reviews", tags=["Reviews"])


@router.post("", response_model=ReviewResponse, status_code=201)
async def create_review(req: ReviewCreate,
                        current_user: User = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)):
    svc = ReviewService(db)
    try:
        review = await svc.create_review(
            from_user_id=current_user.id,
            to_user_id=req.to_user_id,
            claim_id=req.claim_id,
            rating=req.rating,
            content=req.content,
            role=req.role,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return review
