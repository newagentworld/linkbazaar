from datetime import datetime
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.config import Settings
from app.contract import PaymentContract
from app.database import get_db
from app.models import Offer, Claim, User
from app.schemas import ClaimCreate, ClaimResponse

settings = Settings()
router = APIRouter()


def _payment_contract() -> PaymentContract:
    """Helper to instantiate PaymentContract (lazy, avoids startup without env vars)."""
    if not settings.contract_address or not settings.platform_private_key:
        raise RuntimeError("Contract address or platform private key not configured")
    return PaymentContract()


@router.post("/offers/{offer_id}/claims", response_model=ClaimResponse, status_code=status.HTTP_201_CREATED)
def create_claim(
    offer_id: str,
    body: ClaimCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a claim on an offer."""
    offer = db.query(Offer).filter(Offer.offer_id == offer_id).first()
    if offer is None:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.status != "active":
        raise HTTPException(status_code=400, detail="Offer is not active")
    if offer.claimed_count >= offer.max_claims:
        raise HTTPException(
            status_code=400,
            detail="All claims for this offer have been filled",
        )

    claimant = current_user.wallet_address

    # Check duplicate claim
    existing = (
        db.query(Claim)
        .filter(
            Claim.offer_id == offer_id,
            Claim.claimant_wallet == claimant,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=400,
            detail="You have already claimed this offer",
        )

    claim = Claim(
        offer_id=offer_id,
        claimant_wallet=claimant,
        notes=body.notes,
        contact=body.contact,
    )
    db.add(claim)
    offer.claimed_count += 1
    db.commit()
    db.refresh(claim)
    return ClaimResponse.model_validate(claim)


@router.get("/offers/{offer_id}/claims", response_model=List[ClaimResponse])
def list_claims(
    offer_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List claims for an offer. Creator sees all; others see only their own."""
    offer = db.query(Offer).filter(Offer.offer_id == offer_id).first()
    if offer is None:
        raise HTTPException(status_code=404, detail="Offer not found")

    query = db.query(Claim).filter(Claim.offer_id == offer_id)

    if offer.creator_wallet != current_user.wallet_address:
        # Non-creator: only see their own claims
        query = query.filter(Claim.claimant_wallet == current_user.wallet_address)

    claims = query.order_by(Claim.created_at.desc()).all()
    return [ClaimResponse.model_validate(c) for c in claims]


@router.put("/claims/{claim_id}/confirm", response_model=ClaimResponse)
def confirm_claim(
    claim_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Confirm a claim. Only the offer creator can confirm.

    Flow: The advertiser is expected to have called depositPayment on-chain
    before confirming. This endpoint marks the claim as confirmed on-chain
    and stores the confirmation timestamp.
    """
    claim = db.query(Claim).filter(Claim.id == claim_id).first()
    if claim is None:
        raise HTTPException(status_code=404, detail="Claim not found")

    offer = db.query(Offer).filter(Offer.offer_id == claim.offer_id).first()
    if offer is None:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.creator_wallet != current_user.wallet_address:
        raise HTTPException(status_code=403, detail="Not the offer creator")

    if claim.status != "pending":
        raise HTTPException(status_code=400, detail=f"Claim is already {claim.status}")

    # Update DB status
    claim.status = "confirmed"
    claim.confirmed_at = datetime.utcnow()
    db.commit()
    db.refresh(claim)
    return ClaimResponse.model_validate(claim)


@router.put("/claims/{claim_id}/settle", response_model=ClaimResponse)
def settle_claim(
    claim_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Settle a confirmed claim. Only the offer creator can settle.

    This triggers settlePayment on-chain via the platform wallet,
    releasing funds to the publisher.
    """
    claim = db.query(Claim).filter(Claim.id == claim_id).first()
    if claim is None:
        raise HTTPException(status_code=404, detail="Claim not found")

    offer = db.query(Offer).filter(Offer.offer_id == claim.offer_id).first()
    if offer is None:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.creator_wallet != current_user.wallet_address:
        raise HTTPException(status_code=403, detail="Not the offer creator")

    if claim.status != "confirmed":
        raise HTTPException(
            status_code=400,
            detail=f"Claim must be confirmed before settling (current: {claim.status})",
        )

    # Call settlePayment on-chain using platform wallet
    try:
        contract = _payment_contract()
        tx_hash = contract.settle_payment(
            claim.offer_id,
            settings.platform_private_key,
        )
        claim.tx_hash = tx_hash
        claim.status = "settled"
        db.commit()
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"On-chain settlement failed: {str(e)}",
        )

    db.refresh(claim)
    return ClaimResponse.model_validate(claim)


@router.put("/claims/{claim_id}/reject", response_model=ClaimResponse)
def reject_claim(
    claim_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Reject a pending claim. Only the offer creator can reject.

    This triggers rejectPayment on-chain via the platform wallet,
    refunding the advertiser.
    """
    claim = db.query(Claim).filter(Claim.id == claim_id).first()
    if claim is None:
        raise HTTPException(status_code=404, detail="Claim not found")

    offer = db.query(Offer).filter(Offer.offer_id == claim.offer_id).first()
    if offer is None:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.creator_wallet != current_user.wallet_address:
        raise HTTPException(status_code=403, detail="Not the offer creator")

    if claim.status != "pending":
        raise HTTPException(
            status_code=400,
            detail=f"Only pending claims can be rejected (current: {claim.status})",
        )

    # Call rejectPayment on-chain using platform wallet
    try:
        contract = _payment_contract()
        tx_hash = contract.reject_payment(
            claim.offer_id,
            settings.platform_private_key,
        )
        claim.tx_hash = tx_hash
        claim.status = "rejected"
        db.commit()
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"On-chain rejection failed: {str(e)}",
        )

    db.refresh(claim)
    return ClaimResponse.model_validate(claim)
