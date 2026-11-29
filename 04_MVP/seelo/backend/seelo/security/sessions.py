"""서버 세션(05 2장, 13 8장). 세션 생성·삭제. 커밋은 부르는 쪽이 한다."""

from datetime import timedelta

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.responses import Response

from seelo.config import get_settings
from seelo.models.user import Session as SessionRow
from seelo.models.user import User
from seelo.security.csrf import CSRF_COOKIE, new_csrf_value, set_csrf_cookie
from seelo.security.tokens import hash_token, new_token
from seelo.services import audit
from seelo.timeutil import now_utc

SESSION_COOKIE = "seelo_session"


async def create_session(db: AsyncSession, user: User, response: Response) -> SessionRow:
    """세션 행을 추가하고(커밋 안 함) 세션·CSRF 쿠키를 응답에 단다."""
    s = get_settings()
    grant_configured_admin(db, user)
    token, csrf = new_token(), new_csrf_value()
    row = SessionRow(
        user_id=user.id,
        token_hash=hash_token(token),
        csrf_token_hash=hash_token(csrf),
        expires_at=now_utc() + timedelta(days=s.session_ttl_days),
    )
    db.add(row)
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=s.session_ttl_days * 86400,
        httponly=True,
        secure=s.cookie_secure,
        samesite="lax",
        path="/",
    )
    set_csrf_cookie(response, csrf)
    return row


def grant_configured_admin(db: AsyncSession, user: User) -> None:
    """SEELO_ADMIN_EMAILS에 있는 인증 완료 계정이 로그인하면 관리자 역할을 준다(커밋 안 함).

    모든 로그인 경로(비밀번호·인증 링크·소셜)가 이 함수를 지나므로 여기서 한 번만 확인한다.
    인증을 마치지 않은 계정은 같은 이메일이어도 올리지 않는다.
    """
    if (
        user.role != "admin"
        and user.email_verified_at is not None
        and user.email.strip().lower() in get_settings().admin_role_emails
    ):
        user.role = "admin"
        audit.record(db, actor_id=user.id, action="admin.bootstrap", target_type="user", target_id=user.id)


async def delete_sessions(db: AsyncSession, user_id: int, *, except_id: int | None = None) -> None:
    stmt = delete(SessionRow).where(SessionRow.user_id == user_id)
    if except_id is not None:
        stmt = stmt.where(SessionRow.id != except_id)
    await db.execute(stmt)


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")
