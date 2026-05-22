from datetime import datetime
from uuid import uuid4

from sqlalchemy import (
    Boolean, CheckConstraint, Column, DateTime, DECIMAL, ForeignKey, Index,
    Integer, String, Text, UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from src.database import Base


def uuid_pk() -> UUID:
    return UUID(as_uuid=True, primary_key=True, default=uuid4)


def now_utc() -> datetime:
    return datetime.utcnow()


# ─── users ──────────────────────────────────────────────────────────────────

class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    username = Column(String(50), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=True)
    password_hash = Column(String(255), nullable=True)
    avatar_url = Column(Text, nullable=True)
    bio = Column(Text, nullable=True)
    role = Column(String(20), default="user")
    status = Column(String(20), default="active")

    reputation_score = Column(DECIMAL(5, 2), default=0.00)
    total_transactions = Column(Integer, default=0)
    success_rate = Column(DECIMAL(5, 2), default=0.00)

    created_at = Column(DateTime, default=now_utc)
    updated_at = Column(DateTime, default=now_utc, onupdate=now_utc)

    # relationships
    links = relationship("Link", back_populates="publisher")
    claims_as_consumer = relationship("LinkClaim", back_populates="consumer",
                                      foreign_keys="LinkClaim.consumer_id")
    wallet = relationship("Wallet", back_populates="user", uselist=False)
    reviews_given = relationship("Review", back_populates="from_user",
                                 foreign_keys="Review.from_user_id")
    reviews_received = relationship("Review", back_populates="to_user",
                                    foreign_keys="Review.to_user_id")
    withdrawals = relationship("Withdrawal", back_populates="user")

    __table_args__ = (
        CheckConstraint("role IN ('user', 'admin')", name="ck_user_role"),
        CheckConstraint("status IN ('active', 'suspended', 'banned')", name="ck_user_status"),
    )


# ─── categories ─────────────────────────────────────────────────────────────

class Category(Base):
    __tablename__ = "categories"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    name = Column(String(50), unique=True, nullable=False)
    slug = Column(String(50), unique=True, nullable=False)
    description = Column(Text, nullable=True)
    icon = Column(String(100), nullable=True)
    sort_order = Column(Integer, default=0)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=now_utc)

    links = relationship("Link", back_populates="category")


# ─── links ──────────────────────────────────────────────────────────────────

class Link(Base):
    __tablename__ = "links"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    publisher_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    category_id = Column(UUID(as_uuid=True), ForeignKey("categories.id"), nullable=True)

    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    url = Column(Text, nullable=False)
    platform_name = Column(String(100), nullable=True)

    base_reward_desc = Column(String(500), nullable=True)
    extra_bonus = Column(DECIMAL(10, 2), default=0.00)
    extra_bonus_currency = Column(String(10), default="USD")
    extra_bonus_desc = Column(String(200), nullable=True)

    status = Column(String(20), default="active")
    is_verified = Column(Boolean, default=False)

    click_count = Column(Integer, default=0)
    conversion_count = Column(Integer, default=0)
    success_rate = Column(DECIMAL(5, 2), default=0.00)

    max_claims = Column(Integer, default=1, nullable=False)
    claimed_count = Column(Integer, default=0, nullable=False)

    expires_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=now_utc)
    updated_at = Column(DateTime, default=now_utc, onupdate=now_utc)

    # relationships
    publisher = relationship("User", back_populates="links")
    category = relationship("Category", back_populates="links")
    claims = relationship("LinkClaim", back_populates="link")

    __table_args__ = (
        CheckConstraint(
            "status IN ('active', 'paused', 'expired', 'removed', 'completed')",
            name="ck_link_status",
        ),
        Index("idx_links_publisher", "publisher_id"),
        Index("idx_links_category", "category_id"),
        Index("idx_links_status", "status"),
        Index("idx_links_created", "created_at"),
    )


# ─── link_claims ────────────────────────────────────────────────────────────

class LinkClaim(Base):
    __tablename__ = "link_claims"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    link_id = Column(UUID(as_uuid=True), ForeignKey("links.id"), nullable=False)
    consumer_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    status = Column(String(20), default="pending")
    proof_url = Column(Text, nullable=True)
    consumer_note = Column(Text, nullable=True)

    extra_bonus_paid = Column(DECIMAL(10, 2), default=0.00)
    platform_fee = Column(DECIMAL(10, 2), default=0.00)

    created_at = Column(DateTime, default=now_utc)
    confirmed_at = Column(DateTime, nullable=True)
    settled_at = Column(DateTime, nullable=True)

    # relationships
    link = relationship("Link", back_populates="claims")
    consumer = relationship("User", back_populates="claims_as_consumer",
                            foreign_keys=[consumer_id])

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'confirmed', 'settled', 'disputed', 'cancelled')",
            name="ck_claim_status",
        ),
        Index("idx_claims_link", "link_id"),
        Index("idx_claims_consumer", "consumer_id"),
        Index("idx_claims_status", "status"),
    )


# ─── wallets ────────────────────────────────────────────────────────────────

class Wallet(Base):
    __tablename__ = "wallets"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), unique=True, nullable=False)

    balance = Column(DECIMAL(12, 2), default=0.00)
    locked_balance = Column(DECIMAL(12, 2), default=0.00)
    currency = Column(String(10), default="USD")

    updated_at = Column(DateTime, default=now_utc, onupdate=now_utc)

    user = relationship("User", back_populates="wallet")
    transactions = relationship("WalletTransaction", back_populates="wallet")


# ─── wallet_transactions ────────────────────────────────────────────────────

class WalletTransaction(Base):
    __tablename__ = "wallet_transactions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    wallet_id = Column(UUID(as_uuid=True), ForeignKey("wallets.id"), nullable=False)

    type = Column(String(30), nullable=False)
    amount = Column(DECIMAL(12, 2), nullable=False)
    balance_before = Column(DECIMAL(12, 2), nullable=False)
    balance_after = Column(DECIMAL(12, 2), nullable=False)

    reference_type = Column(String(30), nullable=True)
    reference_id = Column(UUID(as_uuid=True), nullable=True)

    description = Column(Text, nullable=True)
    created_at = Column(DateTime, default=now_utc)

    wallet = relationship("Wallet", back_populates="transactions")

    __table_args__ = (
        CheckConstraint(
            "type IN ('deposit', 'withdrawal', "
            "'bonus_lock', 'bonus_release', 'bonus_refund', "
            "'payment_lock', 'payment_release', 'payment_refund', "
            "'platform_fee', 'referral_earning')",
            name="ck_tx_type",
        ),
        Index("idx_wallet_tx_wallet", "wallet_id"),
        Index("idx_wallet_tx_created", "created_at"),
    )


# ─── reviews ────────────────────────────────────────────────────────────────

class Review(Base):
    __tablename__ = "reviews"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    from_user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    to_user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    claim_id = Column(UUID(as_uuid=True), ForeignKey("link_claims.id"), nullable=True)

    rating = Column(Integer, nullable=False)
    content = Column(Text, nullable=True)
    role = Column(String(10), nullable=False)

    created_at = Column(DateTime, default=now_utc)

    from_user = relationship("User", back_populates="reviews_given",
                             foreign_keys=[from_user_id])
    to_user = relationship("User", back_populates="reviews_received",
                           foreign_keys=[to_user_id])

    __table_args__ = (
        CheckConstraint("rating >= 1 AND rating <= 5", name="ck_review_rating"),
        CheckConstraint("role IN ('publisher', 'consumer')", name="ck_review_role"),
        UniqueConstraint("from_user_id", "claim_id", name="uq_review_claim"),
    )


# ─── withdrawals ────────────────────────────────────────────────────────────

class Withdrawal(Base):
    __tablename__ = "withdrawals"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    amount = Column(DECIMAL(12, 2), nullable=False)
    fee = Column(DECIMAL(10, 2), default=0.00)
    net_amount = Column(DECIMAL(12, 2), nullable=False)

    method = Column(String(30), nullable=False)
    account_info = Column(Text, nullable=True)

    status = Column(String(20), default="pending")

    created_at = Column(DateTime, default=now_utc)
    processed_at = Column(DateTime, nullable=True)

    user = relationship("User", back_populates="withdrawals")

    __table_args__ = (
        CheckConstraint(
            "method IN ('alipay', 'wechat', 'paypal', 'bank')",
            name="ck_withdrawal_method",
        ),
        CheckConstraint(
            "status IN ('pending', 'processing', 'completed', 'failed')",
            name="ck_withdrawal_status",
        ),
    )
