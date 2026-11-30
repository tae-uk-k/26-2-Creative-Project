"""통합 관리: 설정 이메일의 관리자 지정, 회원 조회·역할·잠금·세션, 서비스 현황·작업·감사 기록."""

from datetime import timedelta

import pytest
from sqlalchemy import select

from seelo.models.commerce import CommerceJob, CommerceProduct, CommerceShop
from seelo.models.ops import AuditLog
from seelo.models.user import User
from seelo.timeutil import now_utc
from tests.support import login, make_user

pytestmark = pytest.mark.usefixtures("fake_mailer")


async def make_admin(db, email: str = "admin@seelo.test") -> User:
    user = await make_user(db, email)
    user.role = "admin"
    await db.commit()
    return user


async def test_configured_email_becomes_admin_on_login(client, make_client, db, settings_env):
    settings_env(SEELO_ADMIN_EMAILS=" Boss@Seelo.test , other-admin@seelo.test")
    boss = await make_user(db, "boss@seelo.test")
    await make_user(db, "plain@seelo.test")
    r = await login(client, "boss@seelo.test")
    assert r.status_code == 200, r.text
    assert (await client.get("/api/auth/me")).json()["role"] == "admin"
    await db.refresh(boss)
    assert boss.role == "admin"
    logged = await db.scalar(select(AuditLog).where(AuditLog.action == "admin.bootstrap"))
    assert logged is not None and logged.target_id == boss.id
    # 목록에 없는 계정은 그대로 일반 회원이다.
    other = await make_client()
    assert (await login(other, "plain@seelo.test")).status_code == 200
    assert (await other.get("/api/auth/me")).json()["role"] == "owner"


async def test_unverified_configured_email_is_not_promoted(db, settings_env):
    from seelo.security.sessions import grant_configured_admin

    settings_env(SEELO_ADMIN_EMAILS="late@seelo.test")
    user = await make_user(db, "late@seelo.test", verified=False)
    grant_configured_admin(db, user)
    assert user.role == "owner"


async def test_admin_console_is_admin_only(client, db):
    owner = await make_user(db, "owner@seelo.test")
    await login(client, "owner@seelo.test")
    for path in (
        "/api/admin/overview",
        "/api/admin/users",
        f"/api/admin/users/{owner.id}",
        "/api/admin/jobs",
        "/api/admin/audit",
    ):
        r = await client.get(path)
        assert r.status_code == 403, (path, r.text)
    r = await client.post(f"/api/admin/users/{owner.id}/role", json={"role": "admin"})
    assert r.status_code == 403
    await db.refresh(owner)
    assert owner.role == "owner"


async def test_users_list_detail_and_account_actions(make_client, db, settings_env):
    admin = await make_admin(db)
    seller = await make_user(db, "seller@seelo.test")
    locked = await make_user(db, "locked@seelo.test")
    locked.failed_login_count, locked.locked_until = 5, now_utc() + timedelta(minutes=30)
    pending = await make_user(db, "pending@seelo.test", verified=False)
    db.add(
        CommerceShop(
            owner_id=seller.id, platform="cafe24", external_id="sellermall", shop_no=1, name="판매자몰"
        )
    )
    await db.commit()

    seller_client = await make_client()
    assert (await login(seller_client, "seller@seelo.test")).status_code == 200
    client = await make_client()
    assert (await login(client, "admin@seelo.test")).status_code == 200

    listed = (await client.get("/api/admin/users", params={"query": "SELLER"})).json()
    assert listed["total"] == 1
    row = listed["users"][0]
    assert row["email"] == "seller@seelo.test" and row["shops"] == 1 and row["providers"] == ["email"]
    assert row["lastSeenAt"] is not None and row["verified"] is True
    assert "password" not in str(listed)
    assert [
        u["email"] for u in (await client.get("/api/admin/users", params={"state": "locked"})).json()["users"]
    ] == ["locked@seelo.test"]
    assert [
        u["email"]
        for u in (await client.get("/api/admin/users", params={"state": "unverified"})).json()["users"]
    ] == ["pending@seelo.test"]
    assert (await client.get("/api/admin/users", params={"role": "admin"})).json()["total"] == 1

    detail = (await client.get(f"/api/admin/users/{seller.id}")).json()
    assert detail["shops"][0]["name"] == "판매자몰" and detail["hasPassword"] is True
    assert detail["sessions"]["active"] == 1 and detail["isSelf"] is False
    assert (await client.get("/api/admin/users/999999")).status_code == 404

    # 역할 부여·해제와 감사 기록
    r = await client.post(f"/api/admin/users/{seller.id}/role", json={"role": "admin"})
    assert r.status_code == 200 and r.json()["role"] == "admin"
    assert (await seller_client.get("/api/auth/me")).json()["role"] == "admin"
    r = await client.post(f"/api/admin/users/{seller.id}/role", json={"role": "owner"})
    assert r.status_code == 200 and r.json()["role"] == "owner"
    roles = [e["detail"] for e in r.json()["history"] if e["action"] == "admin.user_role"]
    assert roles == [{"from": "admin", "to": "owner"}, {"from": "owner", "to": "admin"}]

    # 막는 경우: 자기 자신, 인증 전 계정, 설정 파일로 지정된 관리자
    r = await client.post(f"/api/admin/users/{admin.id}/role", json={"role": "owner"})
    assert r.status_code == 409 and r.json()["error"]["details"]["reason"] == "self"
    r = await client.post(f"/api/admin/users/{pending.id}/role", json={"role": "admin"})
    assert r.status_code == 409 and r.json()["error"]["details"]["reason"] == "unverified"
    settings_env(SEELO_ADMIN_EMAILS="seller@seelo.test")
    await client.post(f"/api/admin/users/{seller.id}/role", json={"role": "admin"})
    r = await client.post(f"/api/admin/users/{seller.id}/role", json={"role": "owner"})
    assert r.status_code == 409 and r.json()["error"]["details"]["reason"] == "configured_admin"
    assert (await client.get(f"/api/admin/users/{seller.id}")).json()["configuredAdmin"] is True
    settings_env(SEELO_ADMIN_EMAILS="")

    # 잠금 해제
    r = await client.post(f"/api/admin/users/{locked.id}/unlock")
    assert r.status_code == 200 and r.json()["lockedUntil"] is None and r.json()["failedLogins"] == 0

    # 세션 종료: 판매자는 모든 기기에서 로그아웃된다. 자기 세션은 이 화면에서 끊지 않는다.
    r = await client.post(f"/api/admin/users/{seller.id}/sessions/revoke")
    assert r.status_code == 200 and r.json()["sessions"]["active"] == 0
    assert (await seller_client.get("/api/auth/me")).status_code == 401
    r = await client.post(f"/api/admin/users/{admin.id}/sessions/revoke")
    assert r.status_code == 409


async def test_overview_jobs_and_audit(client, db):
    admin = await make_admin(db)
    seller = await make_user(db, "seller@seelo.test")
    shop = CommerceShop(
        owner_id=seller.id,
        platform="smartstore",
        external_id="sellerstore",
        shop_no=1,
        name="판매자스토어",
        manager_status="invited",
    )
    db.add(shop)
    await db.flush()
    product = CommerceProduct(
        shop_id=shop.id,
        external_id="1",
        name="상품",
        identity="모델",
        snapshot={"fields": {}, "raw": {}},
        snapshot_hash="a" * 64,
        snapshot_source="browser",
        facts=[],
        asked_fields=[],
    )
    db.add(product)
    db.add_all(
        [
            CommerceJob(
                shop_id=shop.id,
                kind="collect",
                dedupe_key="c:1",
                status="failed",
                error_code="login_required",
                input={},
                result={},
                finished_at=now_utc(),
            ),
            CommerceJob(
                shop_id=shop.id, kind="apply", dedupe_key="a:1", status="queued", input={}, result={}
            ),
        ]
    )
    await db.commit()
    await login(client, "admin@seelo.test")

    data = (await client.get("/api/admin/overview")).json()
    assert data["users"]["total"] == 2 and data["users"]["admins"] == 1
    assert data["shops"] == {"total": 1, "byManagerStatus": {"invited": 1}} and data["products"] == 1
    assert data["jobs"] == {"queued": 1, "running": 0, "failed24h": 1}
    assert data["settings"]["writesEnabled"] is False and "openaiApiKey" not in str(data)

    jobs = (await client.get("/api/admin/jobs", params={"status": "failed"})).json()
    assert jobs["total"] == 1
    first = jobs["jobs"][0]
    assert (first["kind"], first["errorCode"], first["ownerEmail"]) == (
        "collect",
        "login_required",
        "seller@seelo.test",
    )
    assert (await client.get("/api/admin/jobs", params={"kind": "apply"})).json()["total"] == 1
    assert (await client.get("/api/admin/jobs", params={"kind": "nope"})).status_code == 422

    await client.post(f"/api/admin/users/{seller.id}/unlock")
    entries = (await client.get("/api/admin/audit", params={"action": "admin"})).json()["entries"]
    assert [e["action"] for e in entries] == ["admin.user_unlock"]
    assert entries[0]["actorEmail"] == "admin@seelo.test" and entries[0]["targetId"] == seller.id
    assert (await client.get("/api/admin/audit", params={"actor": "nobody"})).json()["total"] == 0
    assert (await client.get("/api/admin/audit", params={"action": "admin.user_unlock"})).json()["total"] == 1
    assert (await client.get("/api/admin/audit", params={"actor": "ADMIN@"})).json()["total"] == 1
    assert admin.role == "admin"
