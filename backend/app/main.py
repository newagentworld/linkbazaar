from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import Settings
from app.database import engine, Base
from app.routers import auth, offers, claims, safe

settings = Settings()

app = FastAPI(title="LinkBazaar API", version="1.0.0")

# CORS
origins = [o.strip() for o in settings.cors_origins.split(",")]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routers
app.include_router(auth.router, prefix="/api")
app.include_router(offers.router, prefix="/api")
app.include_router(claims.router, prefix="/api")
app.include_router(safe.router, prefix="/api")


@app.on_event("startup")
def on_startup():
    """Create all database tables on startup."""
    Base.metadata.create_all(bind=engine)


@app.get("/health")
def health():
    """Health check endpoint."""
    return {"status": "ok"}
