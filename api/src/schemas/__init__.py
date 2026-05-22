from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field


# ─── Auth ───────────────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=50, pattern=r'^[a-zA-Z0-9_]+$')
    email: str | None = None
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ─── User ───────────────────────────────────────────────────────────────────

class UserResponse(BaseModel):
    id: UUID
    username: str
    email: str | None
    avatar_url: str | None
    bio: str | None
    reputation_score: float
    total_transactions: int
    success_rate: float
    created_at: datetime

    model_config = {"from_attributes": True}


class UserProfileResponse(UserResponse):
    link_count: int = 0
    active_link_count: int = 0


# ─── Category ───────────────────────────────────────────────────────────────

class CategoryResponse(BaseModel):
    id: UUID
    name: str
    slug: str
    description: str | None
    icon: str | None
    sort_order: int
    link_count: int = 0

    model_config = {"from_attributes": True}


# ─── Link ───────────────────────────────────────────────────────────────────

class LinkCreate(BaseModel):
    title: str = Field(..., min_length=5, max_length=200)
    description: str | None = None
    url: str = Field(..., pattern=r'^https?://')
    category_id: UUID | None = None
    platform_name: str | None = Field(None, max_length=100)
    base_reward_desc: str = Field(..., max_length=500)
    extra_bonus: float = Field(default=0.0)
    extra_bonus_currency: str = "USD"
    extra_bonus_desc: str | None = Field(None, max_length=200)
    max_claims: int = Field(default=1, ge=1, le=9999)
    expires_at: datetime | None = None


class LinkUpdate(BaseModel):
    title: str | None = Field(None, min_length=5, max_length=200)
    description: str | None = None
    category_id: UUID | None = None
    base_reward_desc: str | None = Field(None, max_length=500)
    extra_bonus_desc: str | None = Field(None, max_length=200)


class LinkExtraBonusUpdate(BaseModel):
    extra_bonus: float = Field(...)


class LinkResponse(BaseModel):
    id: UUID
    publisher_id: UUID
    category_id: UUID | None
    title: str
    description: str | None
    url: str
    platform_name: str | None
    base_reward_desc: str | None
    extra_bonus: float
    extra_bonus_currency: str
    extra_bonus_desc: str | None
    max_claims: int
    claimed_count: int
    status: str
    is_verified: bool
    click_count: int
    conversion_count: int
    success_rate: float
    expires_at: datetime | None
    created_at: datetime
    updated_at: datetime
    publisher: UserResponse | None = None
    category: CategoryResponse | None = None

    model_config = {"from_attributes": True}


class LinkListResponse(BaseModel):
    items: list[LinkResponse]
    total: int
    page: int
    limit: int
    pages: int


# ─── Claim ──────────────────────────────────────────────────────────────────

class ClaimCreate(BaseModel):
    link_id: UUID


class ClaimConfirm(BaseModel):
    proof_url: str | None = None
    note: str | None = None


class ClaimResponse(BaseModel):
    id: UUID
    link_id: UUID
    consumer_id: UUID
    status: str
    proof_url: str | None
    consumer_note: str | None
    extra_bonus_paid: float
    platform_fee: float
    created_at: datetime
    confirmed_at: datetime | None
    settled_at: datetime | None
    link: LinkResponse | None = None
    consumer: UserResponse | None = None

    model_config = {"from_attributes": True}


# ─── Wallet ─────────────────────────────────────────────────────────────────

class WalletResponse(BaseModel):
    id: UUID
    user_id: UUID
    balance: float
    locked_balance: float
    currency: str

    model_config = {"from_attributes": True}


class WalletTransactionResponse(BaseModel):
    id: UUID
    wallet_id: UUID
    type: str
    amount: float
    balance_before: float
    balance_after: float
    reference_type: str | None
    reference_id: UUID | None
    description: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


# ─── Deposit / Withdraw ─────────────────────────────────────────────────────

class DepositRequest(BaseModel):
    amount: float = Field(..., gt=0)
    payment_method: str | None = None


class WithdrawRequest(BaseModel):
    amount: float = Field(..., gt=0)
    method: str = Field(..., pattern=r'^(alipay|wechat|paypal|bank)$')
    account_info: str = Field(..., min_length=1)


# ─── Review ─────────────────────────────────────────────────────────────────

class ReviewCreate(BaseModel):
    claim_id: UUID
    to_user_id: UUID
    rating: int = Field(..., ge=1, le=5)
    content: str | None = None
    role: str = Field(..., pattern=r'^(publisher|consumer)$')


class ReviewResponse(BaseModel):
    id: UUID
    from_user_id: UUID
    to_user_id: UUID
    claim_id: UUID | None
    rating: int
    content: str | None
    role: str
    created_at: datetime
    from_user: UserResponse | None = None
    to_user: UserResponse | None = None

    model_config = {"from_attributes": True}


# ─── Status Change ──────────────────────────────────────────────────────────

class LinkStatusUpdate(BaseModel):
    status: str = Field(..., pattern=r'^(active|paused|removed|completed)$')


class ClaimStatusUpdate(BaseModel):
    status: str = Field(..., pattern=r'^(confirm|settle|cancel|dispute)$')
