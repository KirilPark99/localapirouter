from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.api.deps import get_current_admin
from app.services.log_service import LogService
from app.schemas.entities import RequestLogRead, LogsSummaryResponse, LogDateFilter

router = APIRouter(prefix="/logs", tags=["Admin Logs"])

@router.get("/provider-health")
async def get_provider_health(
    hours: int = 24,
    provider_name: str | None = None,
    provider_id: int | None = None,
    credential_id: int | None = None,
    model: str | None = None,
    protocol: str | None = None,
    username: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    from app.services.provider_health_service import provider_health
    return await provider_health(db, hours, provider_name=provider_name, provider_id=provider_id,
                                 credential_id=credential_id, model=model, protocol=protocol)


@router.get("/summary", response_model=LogsSummaryResponse)
async def get_logs_summary(
    start_date: Optional[LogDateFilter] = None,
    end_date: Optional[LogDateFilter] = None,
    mode: Optional[str] = None,
    status: Optional[str] = None,
    status_code: Optional[int] = None,
    provider_id: Optional[int] = None,
    model: Optional[str] = None,
    router_key_id: Optional[int] = None,
    credential_id: Optional[int] = None,
    has_error: Optional[bool] = None,
    has_fallback: Optional[bool] = None,
    min_latency: Optional[float] = None,
    is_stream: Optional[bool] = None,
    search: Optional[str] = None,
    username: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    return await LogService.get_logs_summary(
        db,
        start_date=start_date,
        end_date=end_date,
        mode=mode,
        status=status,
        status_code=status_code,
        provider_id=provider_id,
        model=model,
        router_key_id=router_key_id,
        credential_id=credential_id,
        has_error=has_error,
        has_fallback=has_fallback,
        min_latency=min_latency,
        is_stream=is_stream,
        search=search,
    )

@router.get("", response_model=List[RequestLogRead])
async def list_logs(
    response: Response,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    start_date: Optional[LogDateFilter] = None,
    end_date: Optional[LogDateFilter] = None,
    mode: Optional[str] = None,
    status: Optional[str] = None,
    status_code: Optional[int] = None,
    provider_id: Optional[int] = None,
    model: Optional[str] = None,
    router_key_id: Optional[int] = None,
    credential_id: Optional[int] = None,
    has_error: Optional[bool] = None,
    has_fallback: Optional[bool] = None,
    min_latency: Optional[float] = None,
    is_stream: Optional[bool] = None,
    search: Optional[str] = None,
    sort_by: Optional[str] = "created_at",
    sort_order: Optional[str] = "desc",
    username: str = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    total = await LogService.count_logs(
        db,
        start_date=start_date,
        end_date=end_date,
        mode=mode,
        status=status,
        status_code=status_code,
        provider_id=provider_id,
        model=model,
        router_key_id=router_key_id,
        credential_id=credential_id,
        has_error=has_error,
        has_fallback=has_fallback,
        min_latency=min_latency,
        is_stream=is_stream,
        search=search,
    )
    response.headers["X-Total-Count"] = str(total)
    return await LogService.list_logs(
        db,
        limit=limit,
        offset=offset,
        start_date=start_date,
        end_date=end_date,
        mode=mode,
        status=status,
        status_code=status_code,
        provider_id=provider_id,
        model=model,
        router_key_id=router_key_id,
        credential_id=credential_id,
        has_error=has_error,
        has_fallback=has_fallback,
        min_latency=min_latency,
        is_stream=is_stream,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
    )
