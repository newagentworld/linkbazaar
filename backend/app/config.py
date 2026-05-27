from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql://linkbazaar:***@localhost:5432/linkbazaar"
    contract_address: str = ""
    rpc_url: str = "https://mainnet.base.org"
    usdc_address: str = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"
    platform_wallet: str = "0xC353E9E67fbb0473AA9957896A939F5ca556b725"
    platform_private_key: str = ""
    jwt_secret: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440  # 24h
    cors_origins: str = "https://linkbazaar.ai-agent-world.com,http://localhost:5173"

    model_config = {"env_file": ".env"}
