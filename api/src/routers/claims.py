from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import get_current_user
from src.database import get_db
from src.models import User
from src.schemas import (
    ClaimConfirm, ClaimCreate, ClaimResponse, ClaimStatusUpdate,
)
from src.services.claim_service import ClaimService

router = APIRouter(prefix="/api/v1/claims", tags=["Claims"])


@router.post("", response_model=ClaimResponse, status_code=201)
async def create_claim(req: ClaimCreate,
                       current_user: User = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)):
    svc = ClaimService(db)
    try:
        claim = await svc.create_claim(req.link_id, current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return claim


@router.get("")
async def list_claims(
    status: str | None = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    svc = ClaimService(db)
    claims, total = await svc.get_claims_for_user(
        current_user.id, status, page, limit,
    )
    from math import ceil
    return {
        "items": claims,
        "total": total,
        "page": page,
        "limit": limit,
        "pages": max(1, ceil(total / limit)),
    }


@router.get("/{claim_id}", response_model=ClaimResponse)
async def get_claim(claim_id: UUID,
                    current_user: User = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)):
    svc = ClaimService(db)
    claim = await svc.get_claim(claim_id)
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")
    return claim


@router.patch("/{claim_id}/confirm", response_model=ClaimResponse)
async def confirm_claim(claim_id: UUID, req: ClaimConfirm,
                        current_user: User = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)):
    svc = ClaimService(db)
    try:
        claim = await svc.confirm_claim(
            claim_id, current_user.id, req.proof_url, req.note,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return claim


@router.patch("/{claim_id}/settle", response_model=ClaimResponse)
async def settle_claim(claim_id: UUID,
                       current_user: User = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)):
    svc = ClaimService(db)
    try:
        claim = await svc.settle_claim(claim_id, current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return claim


@router.patch("/{claim_id}/cancel", response_model=ClaimResponse)
async def cancel_claim(claim_id: UUID,
                       current_user: User = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)):
    svc = ClaimService(db)
    try:
        claim = await svc.cancel_claim(claim_id, current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return claim


@router.patch("/{claim_id}/dispute", response_model=ClaimResponse)
async def dispute_claim(claim_id: UUID,
                        current_user: User = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)):
    svc = ClaimService(db)
    try:
        claim = await svc.dispute_claim(claim_id, current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return claim
