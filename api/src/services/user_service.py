from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import create_access_token, hash_password, verify_password
from src.models import User
from src.schemas import RegisterRequest


class UserService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def register(self, req: RegisterRequest) -> tuple[User, str]:
        # Check duplicate
        existing = await self.db.execute(
            select(User).where(User.username == req.username)
        )
        if existing.scalar_one_or_none():
            raise ValueError("Username already taken")

        if req.email:
            email_check = await self.db.execute(
                select(User).where(User.email == req.email)
            )
            if email_check.scalar_one_or_none():
                raise ValueError("Email already taken")

        user = User(
            username=req.username,
            email=req.email,
            password_hash=hash_password(req.password),
        )
        self.db.add(user)
        await self.db.flush()  # get user.id, trigger creates wallet

        token = create_access_token(user.id, user.username)
        return user, token

    async def login(self, username: str, password: str) -> tuple[User, str]:
        result = await self.db.execute(
            select(User).where(User.username == username)
        )
        user = result.scalar_one_or_none()
        if not user or not user.password_hash:
            raise ValueError("Invalid credentials")
        if not verify_password(password, user.password_hash):
            raise ValueError("Invalid credentials")
        if user.status != "active":
            raise ValueError("Account is not active")

        token = create_access_token(user.id, user.username)
        return user, token

    async def get_profile(self, user_id) -> User | None:
        result = await self.db.execute(select(User).where(User.id == user_id))
        return result.scalar_one_or_none()

    async def get_public_profile(self, user_id) -> User | None:
        result = await self.db.execute(select(User).where(User.id == user_id))
        return result.scalar_one_or_none()
