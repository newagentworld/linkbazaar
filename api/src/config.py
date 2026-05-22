from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Database
    database_url: str = "postgresql+asyncpg://linkbazaar:linkbazaar@localhost:24432/linkbazaar"

    # Auth
    secret_key: str = "change-this-to-a-random-secret-key"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days

    # Fees
    platform_fee_rate: float = 0.05
    withdrawal_fee_rate: float = 0.02
    withdrawal_fee_fixed: float = 0.50

    # Timeouts (days)
    claim_expire_days: int = 7
    confirm_expire_days: int = 3
    dispute_resolve_days: int = 7
    review_edit_days: int = 7
    withdrawal_cooldown_days: int = 3

    # Limits
    min_withdrawal: float = 1.00
    max_withdrawal: float = 1000.00
    min_extra_bonus: float = 0.00
    max_extra_bonus: float = 100.00

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()
