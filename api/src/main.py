import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.database import init_db
from src.routers.auth import router as auth_router
from src.routers.auth import users_router
from src.routers.claims import router as claims_router
from src.routers.links import router as links_router
from src.routers.reviews import router as reviews_router
from src.routers.wallet import router as wallet_router
from src.services.scheduler import run_scheduler

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("linkbazaar")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Initializing database...")
    await init_db()
    logger.info("Database ready. Starting scheduler...")
    scheduler_task = asyncio.create_task(run_scheduler())
    yield
    # Shutdown
    scheduler_task.cancel()
    try:
        await scheduler_task
    except asyncio.CancelledError:
        pass
    logger.info("LinkBazaar shut down.")


app = FastAPI(
    title="LinkBazaar API",
    description="链接集市 — C2C 推广链接市场",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(auth_router)
app.include_router(users_router)
app.include_router(links_router)
app.include_router(claims_router)
app.include_router(wallet_router)
app.include_router(reviews_router)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "linkbazaar-api"}
