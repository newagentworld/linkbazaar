from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    Boolean,
    DateTime,
    ForeignKey,
)
from sqlalchemy.sql import func

from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    wallet_address = Column(String(42), unique=True, nullable=False, index=True)
    display_name = Column(String(100), nullable=True)
    avatar_url = Column(String(500), nullable=True)
    email = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())


class Offer(Base):
    __tablename__ = "offers"

    id = Column(Integer, primary_key=True, index=True)
    offer_id = Column(String(100), unique=True, nullable=False, index=True)
    creator_wallet = Column(String(42), nullable=False, index=True)
    publisher_wallet = Column(String(42), nullable=False)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    link = Column(String(2000), nullable=False)
    bonus_amount = Column(Integer, nullable=False)  # USDC (6 decimals)
    max_claims = Column(Integer, nullable=False, default=1)
    claimed_count = Column(Integer, default=0)
    status = Column(String(20), default="active")  # active, paused, completed, cancelled
    claim_timeout = Column(Integer, default=0)  # seconds
    is_featured = Column(Boolean, default=False)
    boosted_until = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())


class Claim(Base):
    __tablename__ = "claims"

    id = Column(Integer, primary_key=True, index=True)
    offer_id = Column(String(100), ForeignKey("offers.offer_id"), nullable=False)
    claimant_wallet = Column(String(42), nullable=False, index=True)
    notes = Column(Text, nullable=True)
    contact = Column(String(500), nullable=True)
    status = Column(String(20), default="pending")  # pending, confirmed, settled, rejected
    tx_hash = Column(String(66), nullable=True)
    created_at = Column(DateTime, default=func.now())
    confirmed_at = Column(DateTime, nullable=True)


class AuthNonce(Base):
    __tablename__ = "auth_nonces"

    id = Column(Integer, primary_key=True, index=True)
    wallet_address = Column(String(42), nullable=False, index=True)
    nonce = Column(String(100), nullable=False)
    expires_at = Column(DateTime, nullable=False)
