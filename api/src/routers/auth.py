from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import get_current_user
from src.database import get_db
from src.models import User
from src.schemas import (
    LoginRequest, RegisterRequest, TokenResponse, UserProfileResponse,
    UserResponse, ReviewResponse,
)
from src.services.review_service import ReviewService
from src.services.user_service import UserService

router = APIRouter(prefix="/api/v1/auth", tags=["Auth"])


@router.post("/register", response_model=TokenResponse)
async def register(req: RegisterRequest, db: AsyncSession = Depends(get_db)):
    svc = UserService(db)
    try:
        user, token = await svc.register(req)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return TokenResponse(access_token=token)


@router.post("/login", response_model=TokenResponse)
async def login(req: LoginRequest, db: AsyncSession = Depends(get_db)):
    svc = UserService(db)
    try:
        user, token = await svc.login(req.username, req.password)
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))
    return TokenResponse(access_token=token)


@router.get("/me", response_model=UserResponse)
async def me(current_user: User = Depends(get_current_user)):
    return current_user


users_router = APIRouter(prefix="/api/v1/users", tags=["Users"])


@users_router.get("/{user_id}", response_model=UserProfileResponse)
async def get_user_profile(user_id, db: AsyncSession = Depends(get_db)):
    svc = UserService(db)
    user = await svc.get_profile(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    from sqlalchemy import func, select
    from src.models import Link
    result = await db.execute(
        select(func.count()).where(Link.publisher_id == user.id)
    )
    link_count = result.scalar() or 0
    result2 = await db.execute(
        select(func.count()).where(
            Link.publisher_id == user.id,
            Link.status == "active",
        )
    )
    active_count = result2.scalar() or 0

    return {
        **{k: getattr(user, k) for k in
           ["id", "username", "email", "avatar_url", "bio",
            "reputation_score", "total_transactions", "success_rate", "created_at"]},
        "link_count": link_count,
        "active_link_count": active_count,
    }


@users_router.get("/{user_id}/reviews")
async def get_user_reviews(user_id, page: int = 1, limit: int = 20,
                           db: AsyncSession = Depends(get_db)):
    svc = ReviewService(db)
    reviews, total = await svc.get_reviews(user_id, page, limit)
    return {
        "items": reviews,
        "total": total,
        "page": page,
        "limit": limit,
    }
