import math
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import desc, asc
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import Offer, User
from app.schemas import (
    OfferCreate,
    OfferUpdate,
    OfferResponse,
    PaginatedOffers,
)

router = APIRouter(prefix="/offers")


@router.get("", response_model=PaginatedOffers)
def list_offers(
    search: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    sort_by: str = Query("created_at", regex="^(created_at|bonus_amount)$"),
    sort_order: str = Query("desc", regex="^(asc|desc)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """List offers with optional search, filtering, sorting, and pagination."""
    query = db.query(Offer)

    # Search (fuzzy on title and description)
    if search:
        like_pattern = f"%{search}%"
        query = query.filter(
            Offer.title.ilike(like_pattern) | Offer.description.ilike(like_pattern)
        )

    # Status filter
    if status_filter:
        query = query.filter(Offer.status == status_filter)

    # Sorting
    order_func = desc if sort_order == "desc" else asc
    sort_column = getattr(Offer, sort_by, Offer.created_at)
    query = query.order_by(order_func(sort_column))

    # Pagination
    total = query.count()
    items = query.offset((page - 1) * page_size).limit(page_size).all()
    pages = math.ceil(total / page_size) if total > 0 else 1

    return PaginatedOffers(
        items=[OfferResponse.model_validate(o) for o in items],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )


@router.post("", response_model=OfferResponse, status_code=status.HTTP_201_CREATED)
def create_offer(
    body: OfferCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new offer. The offer_id is auto-generated as 'offer-{integer_id}'."""
    # Generate offer_id from the next auto-increment id
    max_id = db.query(Offer.id).order_by(Offer.id.desc()).first()
    next_id = (max_id[0] + 1) if max_id else 1
    offer_id = f"offer-{next_id}"

    offer = Offer(
        offer_id=offer_id,
        creator_wallet=current_user.wallet_address,
        publisher_wallet=body.publisher_wallet.strip().lower(),
        title=body.title.strip(),
        description=body.description.strip() if body.description else None,
        link=body.link.strip(),
        bonus_amount=body.bonus_amount,
        max_claims=body.max_claims,
        claim_timeout=body.claim_timeout,
        is_featured=body.is_featured,
        boosted_until=body.boosted_until,
    )
    db.add(offer)
    db.commit()
    db.refresh(offer)
    return OfferResponse.model_validate(offer)


@router.get("/{offer_id}", response_model=OfferResponse)
def get_offer(offer_id: str, db: Session = Depends(get_db)):
    """Get a single offer by its offer_id string."""
    offer = db.query(Offer).filter(Offer.offer_id == offer_id).first()
    if offer is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Offer not found",
        )
    return OfferResponse.model_validate(offer)


@router.put("/{offer_id}", response_model=OfferResponse)
def update_offer(
    offer_id: str,
    body: OfferUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update an offer. Only the creator may update."""
    offer = db.query(Offer).filter(Offer.offer_id == offer_id).first()
    if offer is None:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.creator_wallet != current_user.wallet_address:
        raise HTTPException(status_code=403, detail="Not the creator of this offer")

    update_data = body.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(offer, field, value)
    db.commit()
    db.refresh(offer)
    return OfferResponse.model_validate(offer)


@router.delete("/{offer_id}", response_model=OfferResponse)
def cancel_offer(
    offer_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Soft-delete an offer by setting status to 'cancelled'."""
    offer = db.query(Offer).filter(Offer.offer_id == offer_id).first()
    if offer is None:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.creator_wallet != current_user.wallet_address:
        raise HTTPException(status_code=403, detail="Not the creator of this offer")

    offer.status = "cancelled"
    db.commit()
    db.refresh(offer)
    return OfferResponse.model_validate(offer)
