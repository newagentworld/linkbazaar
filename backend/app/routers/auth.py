from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth import generate_nonce, verify_siwe_signature, create_access_token, get_current_user
from app.database import get_db
from app.models import User, AuthNonce
from app.schemas import (
    NonceRequest,
    NonceResponse,
    VerifyRequest,
    TokenResponse,
    UserResponse,
    UserUpdate,
)

router = APIRouter(prefix="/auth")


@router.post("/nonce", response_model=NonceResponse)
def request_nonce(body: NonceRequest, db: Session = Depends(get_db)):
    """Generate a nonce for the given wallet."""
    wallet = body.wallet.strip().lower()
    nonce, message = generate_nonce(db, wallet)
    return NonceResponse(nonce=nonce, message=message, expires_in=30)


@router.post("/verify", response_model=TokenResponse)
def verify_signature(body: VerifyRequest, db: Session = Depends(get_db)):
    """Verify SIWE signature and issue JWT."""
    wallet = body.wallet.strip().lower()

    # Validate nonce exists and is not expired
    nonce_record = (
        db.query(AuthNonce)
        .filter(
            AuthNonce.wallet_address == wallet,
            AuthNonce.nonce == body.message.split("Nonce: ")[1].split("\n")[0]
            if "Nonce: " in body.message
            else "",
        )
        .order_by(AuthNonce.expires_at.desc())
        .first()
    )

    if nonce_record is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No valid nonce found. Please request a new nonce.",
        )

    if nonce_record.expires_at < datetime.utcnow():
        db.delete(nonce_record)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nonce expired. Please request a new one.",
        )

    # Verify the signature
    if not verify_siwe_signature(wallet, body.message, body.signature):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Signature verification failed",
        )

    # Delete the used nonce
    db.query(AuthNonce).filter(AuthNonce.wallet_address == wallet).delete()
    db.commit()

    # Auto-create user if first login
    user = db.query(User).filter(User.wallet_address == wallet).first()
    if user is None:
        user = User(wallet_address=wallet)
        db.add(user)
        db.commit()
        db.refresh(user)

    # Generate JWT
    access_token = create_access_token(wallet)
    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """Return the authenticated user's profile."""
    return UserResponse.model_validate(current_user)


@router.put("/me", response_model=UserResponse)
def update_me(
    body: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update the authenticated user's profile."""
    update_data = body.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(current_user, field, value)
    db.commit()
    db.refresh(current_user)
    return UserResponse.model_validate(current_user)
