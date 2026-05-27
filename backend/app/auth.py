import uuid
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import JWTError, jwt
from sqlalchemy.orm import Session
from web3 import Web3
from eth_account.messages import encode_defunct

from app.config import Settings
from app.database import get_db
from app.models import User, AuthNonce

settings = Settings()
security = HTTPBearer()


# ── Nonce ──────────────────────────────────────────────────────────────────────

def generate_nonce(db: Session, wallet: str) -> tuple[str, str]:
    """Generate a nonce for SIWE-style login.

    Returns (nonce, full_message).
    """
    nonce = uuid.uuid4().hex
    message = f"LinkBazaar Login\nNonce: {nonce}\nWallet: {wallet}"

    auth_nonce = AuthNonce(
        wallet_address=wallet.lower(),
        nonce=nonce,
        expires_at=datetime.utcnow() + timedelta(seconds=30),
    )
    db.add(auth_nonce)
    db.commit()
    return nonce, message


# ── Signature verification ─────────────────────────────────────────────────────

def verify_siwe_signature(wallet: str, message: str, signature: str) -> bool:
    """Verify an EIP-191 (personal_sign) signature."""
    w3 = Web3()
    try:
        message_hash = encode_defunct(text=message)
        recovered = w3.eth.account.recover_message(message_hash, signature=signature)
        return recovered.lower() == wallet.lower()
    except Exception:
        return False


# ── JWT ────────────────────────────────────────────────────────────────────────

def create_access_token(wallet: str) -> str:
    """Create a JWT access token for the given wallet address."""
    expire = datetime.utcnow() + timedelta(minutes=settings.jwt_expire_minutes)
    payload = {
        "sub": wallet.lower(),
        "wallet": wallet.lower(),
        "exp": expire,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> Optional[str]:
    """Decode a JWT and return the wallet address, or None on failure."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
        wallet: str = payload.get("wallet")
        return wallet.lower() if wallet else None
    except JWTError:
        return None


# ── Dependency ─────────────────────────────────────────────────────────────────

def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    """FastAPI dependency that extracts and validates the JWT, then returns the User."""
    wallet = decode_access_token(credentials.credentials)
    if wallet is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(User).filter(User.wallet_address == wallet).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )
    return user
