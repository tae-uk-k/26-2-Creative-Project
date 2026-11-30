"""/api 아래 모든 라우터(13 7장). 새 라우터 모듈은 ROUTERS에 순서대로 더한다."""

from fastapi import APIRouter, Depends

from seelo.api import (
    account,
    admin,
    admin_console,
    auth,
    commerce,
    diagnosis,
    fix_connect,
    fix_plans,
    fix_report,
    fix_requests,
    geo_check,
    health,
    home,
    kakao_webhook,
    oauth,
    reports,
    runs,
    stores,
)
from seelo.api.deps import load_session, verify_csrf

ROUTERS = [
    health.router,
    auth.router,
    oauth.router,
    kakao_webhook.router,
    account.router,
    commerce.router,
    geo_check.router,
    home.router,
    stores.router,
    runs.router,
    diagnosis.router,
    fix_requests.router,
    fix_connect.router,
    fix_plans.router,
    fix_report.router,
    reports.router,
    admin.router,
    admin_console.router,
]

api_router = APIRouter(dependencies=[Depends(load_session), Depends(verify_csrf)])
for r in ROUTERS:
    api_router.include_router(r)
