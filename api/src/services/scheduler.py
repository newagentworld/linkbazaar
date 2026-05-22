import asyncio
from datetime import datetime, timedelta

from sqlalchemy import select

from src.config import settings
from src.database import async_session_factory
from src.models import LinkClaim
from src.services.claim_service import ClaimService


async def auto_cancel_expired_claims():
    """Cancel claims that have been pending for too long"""
    cutoff = datetime.utcnow() - timedelta(days=settings.claim_expire_days)
    async with async_session_factory() as db:
        result = await db.execute(
            select(LinkClaim).where(
                LinkClaim.status == "pending",
                LinkClaim.created_at < cutoff,
            )
        )
        claims = result.scalars().all()
        svc = ClaimService(db)
        for claim in claims:
            try:
                await svc._do_cancel(claim)
            except Exception as e:
                print(f"[Scheduler] Failed to auto-cancel claim {claim.id}: {e}")
        if claims:
            await db.commit()
            print(f"[Scheduler] Auto-cancelled {len(claims)} expired claims")


async def auto_settle_confirmed():
    """Auto-settle claims where publisher hasn't acted for too long"""
    cutoff = datetime.utcnow() - timedelta(days=settings.confirm_expire_days)
    async with async_session_factory() as db:
        result = await db.execute(
            select(LinkClaim).where(
                LinkClaim.status == "confirmed",
                LinkClaim.confirmed_at < cutoff,
            )
        )
        claims = result.scalars().all()

        svc = ClaimService(db)
        settled = 0
        for claim in claims:
            try:
                await svc._do_settle(claim)
                settled += 1
            except Exception as e:
                print(f"[Scheduler] Failed to auto-settle claim {claim.id}: {e}")

        if settled:
            await db.commit()
            print(f"[Scheduler] Auto-settled {settled} confirmed claims")


async def run_scheduler():
    """Run background scheduler every hour"""
    while True:
        try:
            await auto_cancel_expired_claims()
        except Exception as e:
            print(f"[Scheduler] cancel error: {e}")
        try:
            await auto_settle_confirmed()
        except Exception as e:
            print(f"[Scheduler] settle error: {e}")
        await asyncio.sleep(3600)  # every hour
