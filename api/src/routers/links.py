from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth import get_current_user
from src.database import get_db
from src.models import Link, User
from src.schemas import (
    CategoryResponse, LinkCreate, LinkExtraBonusUpdate, LinkListResponse,
    LinkResponse, LinkStatusUpdate, LinkUpdate, UserResponse,
)
from src.services.link_service import LinkService

router = APIRouter(prefix="/api/v1/links", tags=["Links"])


@router.get("/categories", response_model=list[CategoryResponse])
async def list_categories(db: AsyncSession = Depends(get_db)):
    svc = LinkService(db)
    cats = await svc.get_categories()
    from sqlalchemy import func, select
    from src.models import Link as LinkModel
    result = []
    for cat in cats:
        count_result = await db.execute(
            select(func.count()).where(
                LinkModel.category_id == cat.id,
                LinkModel.status == "active",
            )
        )
        link_count = count_result.scalar() or 0
        result.append({
            "id": cat.id,
            "name": cat.name,
            "slug": cat.slug,
            "description": cat.description,
            "icon": cat.icon,
            "sort_order": cat.sort_order,
            "link_count": link_count,
        })
    return result


@router.post("", response_model=LinkResponse, status_code=201)
async def create_link(req: LinkCreate,
                      current_user: User = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)):
    svc = LinkService(db)
    try:
        link = await svc.create(req, current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return link


@router.get("", response_model=LinkListResponse)
async def list_links(
    category_id: UUID | None = Query(None),
    platform_name: str | None = Query(None),
    min_extra_bonus: float | None = Query(None),
    publisher_id: UUID | None = Query(None),
    is_verified: bool | None = Query(None),
    sort_by: str = Query("extra_bonus", pattern=r"^(extra_bonus|created_at|success_rate|click_count)$"),
    sort_order: str = Query("desc", pattern=r"^(asc|desc)$"),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    svc = LinkService(db)
    links, total = await svc.list_links(
        category_id=category_id,
        platform_name=platform_name,
        min_extra_bonus=min_extra_bonus,
        publisher_id=publisher_id,
        is_verified=is_verified,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        limit=limit,
    )
    pages = max(1, (total + limit - 1) // limit)
    return LinkListResponse(
        items=links,
        total=total,
        page=page,
        limit=limit,
        pages=pages,
    )


@router.get("/{link_id}", response_model=LinkResponse)
async def get_link(link_id: UUID, db: AsyncSession = Depends(get_db)):
    svc = LinkService(db)
    link = await svc.get_by_id(link_id)
    if not link:
        raise HTTPException(status_code=404, detail="Link not found")
    return link


@router.put("/{link_id}", response_model=LinkResponse)
async def update_link(link_id: UUID, req: LinkUpdate,
                      current_user: User = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)):
    svc = LinkService(db)
    try:
        link = await svc.update(link_id, current_user.id, req)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return link


@router.patch("/{link_id}/extra-bonus", response_model=LinkResponse)
async def update_extra_bonus(link_id: UUID, req: LinkExtraBonusUpdate,
                              current_user: User = Depends(get_current_user),
                              db: AsyncSession = Depends(get_db)):
    svc = LinkService(db)
    try:
        link = await svc.update_extra_bonus(
            link_id, current_user.id, Decimal(str(req.extra_bonus)),
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return link


@router.patch("/{link_id}/status", response_model=LinkResponse)
async def update_link_status(link_id: UUID, req: LinkStatusUpdate,
                              current_user: User = Depends(get_current_user),
                              db: AsyncSession = Depends(get_db)):
    svc = LinkService(db)
    try:
        link = await svc.set_status(link_id, current_user.id, req.status)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return link
