"""통합 관리 API(관리자 전용): /api/admin/overview·users·jobs·audit."""

from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from seelo.api.deps import require_admin
from seelo.db import get_db
from seelo.models.user import User
from seelo.services import admin_console as console

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])

JOB_KINDS = "^(collect|apply|rollback|verify|catalog|prepare|forget_session|measure)$"


class RoleChange(BaseModel):
    role: Literal["owner", "admin"]


@router.get("/overview")
async def overview(db: AsyncSession = Depends(get_db)) -> dict:
    """회원·스토어·정비안·작업 수와 비밀값을 뺀 서버 설정 상태."""
    return await console.overview(db)


@router.get("/users")
async def users(
    query: str = Query(default="", max_length=200),
    role: str | None = Query(default=None, pattern="^(owner|admin)$"),
    state: str | None = Query(default=None, pattern="^(unverified|locked)$"),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await console.users(db, query=query, role=role, state=state, page=page, page_size=page_size)


@router.get("/users/{user_id}")
async def user_detail(
    user_id: int, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)
) -> dict:
    return await console.user_detail(db, admin, user_id)


@router.post("/users/{user_id}/role")
async def set_role(
    user_id: int, body: RoleChange, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)
) -> dict:
    """역할 변경. 자기 자신·마지막 관리자·설정 파일 지정 관리자는 내리지 않는다."""
    return await console.set_role(db, admin, user_id, body.role)


@router.post("/users/{user_id}/unlock")
async def unlock(
    user_id: int, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)
) -> dict:
    """로그인 실패로 잠긴 계정을 푼다."""
    return await console.unlock(db, admin, user_id)


@router.post("/users/{user_id}/sessions/revoke")
async def revoke_sessions(
    user_id: int, db: AsyncSession = Depends(get_db), admin: User = Depends(require_admin)
) -> dict:
    """모든 기기에서 로그아웃시킨다. 계정·데이터는 그대로 둔다."""
    return await console.revoke_sessions(db, admin, user_id)


@router.get("/jobs")
async def jobs(
    status: str | None = Query(default=None, pattern="^(queued|running|succeeded|failed)$"),
    kind: str | None = Query(default=None, pattern=JOB_KINDS),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await console.jobs(db, status=status, kind=kind, page=page, page_size=page_size)


@router.get("/audit")
async def audit_logs(
    action: str | None = Query(default=None, max_length=60, pattern=r"^[a-z_]+(\.[a-z_]+)?$"),
    actor: str = Query(default="", max_length=200),
    page: int = Query(default=1, ge=1, le=10000),
    page_size: int = Query(default=30, ge=1, le=100, alias="pageSize"),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await console.audit_logs(db, action=action, actor=actor, page=page, page_size=page_size)
