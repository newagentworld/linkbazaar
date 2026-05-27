from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


# ── Auth ──────────────────────────────────────────────────────────────────────

class NonceRequest(BaseModel):
    wallet: str = Field(..., description="EVM wallet address (0x...)")

class NonceResponse(BaseModel):
    nonce: str
    message: str
    expires_in: int = 30

class VerifyRequest(BaseModel):
    wallet: str
    message: str
    signature: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: "UserResponse"

class UserResponse(BaseModel):
    id: int
    wallet_address: str
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    email: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}

class UserUpdate(BaseModel):
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    email: Optional[str] = None


# ── Offer ──────────────────────────────────────────────────────────────────────

class OfferCreate(BaseModel):
    """Payload for creating a new offer."""
    publisher_wallet: str = Field(..., description="Wallet of the publisher who will perform the task")
    title: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None
    link: str = Field(..., max_length=2000)
    bonus_amount: int = Field(..., ge=0, description="USDC amount (6 decimals)")
    max_claims: int = Field(default=1, ge=1)
    claim_timeout: int = Field(default=0, ge=0)
    is_featured: bool = False
    boosted_until: Optional[datetime] = None

class OfferUpdate(BaseModel):
    """Payload for updating an existing offer."""
    title: Optional[str] = Field(None, max_length=200)
    description: Optional[str] = None
    link: Optional[str] = Field(None, max_length=2000)
    bonus_amount: Optional[int] = Field(None, ge=0)
    max_claims: Optional[int] = Field(None, ge=1)
    status: Optional[str] = None
    claim_timeout: Optional[int] = Field(None, ge=0)
    is_featured: Optional[bool] = None
    boosted_until: Optional[datetime] = None

class OfferResponse(BaseModel):
    id: int
    offer_id: str
    creator_wallet: str
    publisher_wallet: str
    title: str
    description: Optional[str] = None
    link: str
    bonus_amount: int
    max_claims: int
    claimed_count: int
    status: str
    claim_timeout: int
    is_featured: bool
    boosted_until: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}

class PaginatedOffers(BaseModel):
    items: list[OfferResponse]
    total: int
    page: int
    page_size: int
    pages: int


# ── Claim ──────────────────────────────────────────────────────────────────────

class ClaimCreate(BaseModel):
    notes: Optional[str] = None
    contact: Optional[str] = Field(None, max_length=500)

class ClaimResponse(BaseModel):
    id: int
    offer_id: str
    claimant_wallet: str
    notes: Optional[str] = None
    contact: Optional[str] = None
    status: str
    tx_hash: Optional[str] = None
    created_at: datetime
    confirmed_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


# Re-point forward references
TokenResponse.model_rebuild()
