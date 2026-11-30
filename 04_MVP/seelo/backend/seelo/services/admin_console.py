"""통합 관리(관리자 전용): 서비스 현황·회원·작업 기록·감사 기록 조회와 회원 계정 관리.

고객 데이터의 승인·정비를 대신하지 않는다. 회원에게 하는 행동은 역할 변경·잠금 해제·세션 종료뿐이다.
비밀번호 해시·토큰·세션 값은 응답에 넣지 않는다. 모든 변경은 감사 기록을 남긴다.
"""

from datetime import timedelta

from sqlalchemy import delete, func, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from seelo.config import get_settings
from seelo.errors import AppError
from seelo.models.commerce import CommerceJob, CommercePlan, CommerceProduct, CommerceShop
from seelo.models.ops import AuditLog
from seelo.models.user import AuthIdentity, User
from seelo.models.user import Session as SessionRow
from seelo.services import audit
from seelo.timeutil import now_utc

ACTIVE_JOB = ("queued", "running")


def _iso(value) -> str | None:
    return value.isoformat() if value else None


def _escape(text: str) -> str:
    return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _locked(user: User) -> bool:
    return user.locked_until is not None and user.locked_until > now_utc()


async def overview(db: AsyncSession) -> dict:
    now = now_utc()
    week, day = now - timedelta(days=7), now - timedelta(days=1)
    users = (
        await db.execute(
            select(
                func.count(),
                func.count().filter(User.email_verified_at.is_not(None)),
                func.count().filter(User.role == "admin"),
                func.count().filter(User.locked_until > now),
                func.count().filter(User.created_at >= week),
            ).select_from(User)
        )
    ).one()
    active = await db.scalar(
        select(func.count(func.distinct(SessionRow.user_id))).where(SessionRow.last_seen_at >= week)
    )
    shops = dict(
        (
            await db.execute(
                select(CommerceShop.manager_status, func.count()).group_by(CommerceShop.manager_status)
            )
        ).all()
    )
    plans = dict(
        (await db.execute(select(CommercePlan.status, func.count()).group_by(CommercePlan.status))).all()
    )
    jobs = dict(
        (
            await db.execute(
                select(CommerceJob.status, func.count())
                .where(CommerceJob.status.in_(ACTIVE_JOB))
                .group_by(CommerceJob.status)
            )
        ).all()
    )
    failed = await db.scalar(
        select(func.count()).where(CommerceJob.status == "failed", CommerceJob.finished_at >= day)
    )
    s = get_settings()
    return {
        "users": {
            "total": users[0],
            "verified": users[1],
            "admins": users[2],
            "locked": users[3],
            "new7d": users[4],
            "active7d": active or 0,
        },
        "shops": {"total": sum(shops.values()), "byManagerStatus": shops},
        "products": await db.scalar(select(func.count()).select_from(CommerceProduct)) or 0,
        "plans": plans,
        "jobs": {
            "queued": jobs.get("queued", 0),
            "running": jobs.get("running", 0),
            # AI 노출 측정도 작업(kind=measure)이라 이 수에 들어 있다.
            "failed24h": failed or 0,
        },
        # 비밀값은 넣지 않는다. 설정 여부와 공개해도 되는 동작 값만 보여 준다.
        "settings": {
            "appEnv": s.app_env,
            "editMode": s.commerce_edit_mode,
            "writesEnabled": s.commerce_writes_enabled,
            "writeTargetShops": len(s.commerce_write_targets),
            "browserRunner": s.commerce_browser_runner,
            "aiBackend": s.ai_backend,
            "planModel": bool(s.openai_plan_model),
            "measureModels": {"openai": bool(s.openai_measure_model), "gemini": bool(s.gemini_measure_model)},
            "webDiscovery": s.commerce_web_discovery,
            "autoPrepare": s.commerce_auto_prepare,
            "autoMeasure": s.commerce_auto_measure,
            "configuredAdmins": len(s.admin_role_emails),
        },
    }


async def _providers(db: AsyncSession, ids: list[int]) -> dict[int, list[str]]:
    found: dict[int, list[str]] = {i: [] for i in ids}
    if ids:
        for user_id, provider in await db.execute(
            select(AuthIdentity.user_id, AuthIdentity.provider)
            .where(AuthIdentity.user_id.in_(ids))
            .order_by(AuthIdentity.id)
        ):
            found[user_id].append(provider)
    return found


async def users(
    db: AsyncSession, *, query: str, role: str | None, state: str | None, page: int, page_size: int
) -> dict:
    now = now_utc()
    condition = true()
    if query.strip():
        condition = condition & User.email.ilike(_escape(query.strip().lower()), escape="\\")
    if role:
        condition = condition & (User.role == role)
    if state == "unverified":
        condition = condition & User.email_verified_at.is_(None)
    elif state == "locked":
        condition = condition & (User.locked_until > now)
    total = await db.scalar(select(func.count()).select_from(User).where(condition))
    rows = list(
        await db.scalars(
            select(User)
            .where(condition)
            .order_by(User.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    ids = [u.id for u in rows]
    providers = await _providers(db, ids)
    seen: dict[int, object] = {}
    shops: dict[int, int] = {}
    if ids:
        seen = dict(
            (
                await db.execute(
                    select(SessionRow.user_id, func.max(SessionRow.last_seen_at))
                    .where(SessionRow.user_id.in_(ids))
                    .group_by(SessionRow.user_id)
                )
            ).all()
        )
        shops = dict(
            (
                await db.execute(
                    select(CommerceShop.owner_id, func.count())
                    .where(CommerceShop.owner_id.in_(ids))
                    .group_by(CommerceShop.owner_id)
                )
            ).all()
        )
    return {
        "total": total or 0,
        "page": page,
        "pageSize": page_size,
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "role": u.role,
                "verified": u.email_verified_at is not None,
                "locked": _locked(u),
                "providers": providers[u.id],
                "createdAt": _iso(u.created_at),
                "lastSeenAt": _iso(seen.get(u.id)),
                "shops": shops.get(u.id, 0),
            }
            for u in rows
        ],
    }


def _audit_view(row: AuditLog, email: str | None) -> dict:
    return {
        "id": row.id,
        "action": row.action,
        "actorId": row.actor_id,
        "actorEmail": email,
        "targetType": row.target_type,
        "targetId": row.target_id,
        "detail": row.detail or {},
        "createdAt": _iso(row.created_at),
    }


async def user_detail(db: AsyncSession, admin: User, user_id: int) -> dict:
    user = await db.get(User, user_id)
    if user is None:
        raise AppError("NOT_FOUND")
    providers = (await _providers(db, [user.id]))[user.id]
    sessions = (
        await db.execute(
            select(func.count(), func.max(SessionRow.last_seen_at)).where(
                SessionRow.user_id == user.id, SessionRow.expires_at > now_utc()
            )
        )
    ).one()
    shop_rows = (
        await db.execute(
            select(CommerceShop, func.count(CommerceProduct.id))
            .outerjoin(CommerceProduct, CommerceProduct.shop_id == CommerceShop.id)
            .where(CommerceShop.owner_id == user.id)
            .group_by(CommerceShop.id)
            .order_by(CommerceShop.id.desc())
        )
    ).all()
    history = (
        await db.execute(
            select(AuditLog, User.email)
            .outerjoin(User, User.id == AuditLog.actor_id)
            .where(
                or_(
                    AuditLog.actor_id == user.id,
                    (AuditLog.target_type == "user") & (AuditLog.target_id == user.id),
                )
            )
            .order_by(AuditLog.id.desc())
            .limit(20)
        )
    ).all()
    return {
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "verifiedAt": _iso(user.email_verified_at),
        "termsAgreedAt": _iso(user.terms_agreed_at),
        "createdAt": _iso(user.created_at),
        "providers": providers,
        "hasPassword": user.password_hash is not None,
        "failedLogins": user.failed_login_count,
        "lockedUntil": _iso(user.locked_until) if _locked(user) else None,
        "sessions": {"active": sessions[0], "lastSeenAt": _iso(sessions[1])},
        "isSelf": user.id == admin.id,
        # 설정 파일로 지정된 관리자는 역할을 거둬도 다음 로그인 때 다시 관리자가 된다.
        "configuredAdmin": user.email.strip().lower() in get_settings().admin_role_emails,
        "shops": [
            {
                "id": shop.id,
                "platform": shop.platform,
                "name": shop.name,
                "externalId": shop.external_id,
                "managerStatus": shop.manager_status,
                "products": products,
            }
            for shop, products in shop_rows
        ],
        "history": [_audit_view(row, email) for row, email in history],
    }


async def _target(db: AsyncSession, admin: User, user_id: int) -> User:
    user = await db.scalar(select(User).where(User.id == user_id).with_for_update())
    if user is None:
        raise AppError("NOT_FOUND")
    if user.id == admin.id:
        # 자기 역할·세션을 이 화면에서 바꾸면 관리 화면에서 바로 잠길 수 있다. 계정 화면을 쓴다.
        raise AppError("INVALID_STATE", {"reason": "self"})
    return user


async def set_role(db: AsyncSession, admin: User, user_id: int, role: str) -> dict:
    user = await _target(db, admin, user_id)
    if user.role != role:
        if role == "admin" and user.email_verified_at is None:
            raise AppError("INVALID_STATE", {"reason": "unverified"})
        if role == "owner":
            if user.email.strip().lower() in get_settings().admin_role_emails:
                raise AppError("INVALID_STATE", {"reason": "configured_admin"})
            admins = await db.scalar(select(func.count()).select_from(User).where(User.role == "admin"))
            if (admins or 0) <= 1:
                raise AppError("INVALID_STATE", {"reason": "last_admin"})
        before, user.role = user.role, role
        audit.record(
            db,
            actor_id=admin.id,
            action="admin.user_role",
            target_type="user",
            target_id=user.id,
            detail={"from": before, "to": role},
        )
        await db.commit()
    return await user_detail(db, admin, user.id)


async def unlock(db: AsyncSession, admin: User, user_id: int) -> dict:
    user = await _target(db, admin, user_id)
    user.failed_login_count, user.locked_until = 0, None
    audit.record(db, actor_id=admin.id, action="admin.user_unlock", target_type="user", target_id=user.id)
    await db.commit()
    return await user_detail(db, admin, user.id)


async def revoke_sessions(db: AsyncSession, admin: User, user_id: int) -> dict:
    user = await _target(db, admin, user_id)
    result = await db.execute(delete(SessionRow).where(SessionRow.user_id == user.id))
    audit.record(
        db,
        actor_id=admin.id,
        action="admin.user_sessions",
        target_type="user",
        target_id=user.id,
        detail={"revoked": result.rowcount or 0},
    )
    await db.commit()
    return await user_detail(db, admin, user.id)


async def jobs(db: AsyncSession, *, status: str | None, kind: str | None, page: int, page_size: int) -> dict:
    condition = true()
    if status:
        condition = condition & (CommerceJob.status == status)
    if kind:
        condition = condition & (CommerceJob.kind == kind)
    total = await db.scalar(select(func.count()).select_from(CommerceJob).where(condition))
    rows = (
        await db.execute(
            select(CommerceJob, CommerceShop.name, CommerceShop.platform, User.email)
            .join(CommerceShop, CommerceShop.id == CommerceJob.shop_id)
            .join(User, User.id == CommerceShop.owner_id)
            .where(condition)
            .order_by(CommerceJob.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()
    return {
        "total": total or 0,
        "page": page,
        "pageSize": page_size,
        "jobs": [
            {
                "id": job.id,
                "kind": job.kind,
                "status": job.status,
                "errorCode": job.error_code,
                "shopId": job.shop_id,
                "shopName": name,
                "platform": platform,
                "ownerEmail": email,
                "productId": job.product_id,
                "planId": job.plan_id,
                "createdAt": _iso(job.created_at),
                "startedAt": _iso(job.started_at),
                "finishedAt": _iso(job.finished_at),
            }
            for job, name, platform, email in rows
        ],
    }


async def audit_logs(db: AsyncSession, *, action: str | None, actor: str, page: int, page_size: int) -> dict:
    condition = true()
    if action:
        # 'commerce'처럼 묶음 이름만 주면 그 묶음 전체를 본다.
        condition = condition & (
            (AuditLog.action == action) | AuditLog.action.like(_escape(action)[1:-1] + ".%", escape="\\")
        )
    if actor.strip():
        condition = condition & User.email.ilike(_escape(actor.strip().lower()), escape="\\")
    base = select(AuditLog, User.email).outerjoin(User, User.id == AuditLog.actor_id).where(condition)
    total = await db.scalar(select(func.count()).select_from(base.subquery()))
    rows = (
        await db.execute(base.order_by(AuditLog.id.desc()).offset((page - 1) * page_size).limit(page_size))
    ).all()
    return {
        "total": total or 0,
        "page": page,
        "pageSize": page_size,
        "entries": [_audit_view(row, email) for row, email in rows],
    }
