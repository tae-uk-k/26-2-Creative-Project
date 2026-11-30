"""가입 전 무료 GEO 점검(랜딩 '무료 진단받기'). 로그인 없이 쓴다. IP마다 분당 5번."""

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from seelo.api.auth import client_ip
from seelo.db import get_db
from seelo.integrations import get_clients
from seelo.schemas.geo_check import GeoCheckIn, GeoCheckOut
from seelo.security import ratelimit
from seelo.services import geo_check

router = APIRouter(prefix="/geo-check", tags=["무료 진단"])


@router.post("", response_model=GeoCheckOut)
async def run(body: GeoCheckIn, request: Request, db: AsyncSession = Depends(get_db)) -> dict:
    await ratelimit.hit(db, "geo_check", client_ip(request))
    await db.commit()
    return await geo_check.check(get_clients().website, body.url)
