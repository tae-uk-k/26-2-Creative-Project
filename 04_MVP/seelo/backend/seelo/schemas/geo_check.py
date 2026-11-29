"""가입 전 무료 GEO 점검 API 계약."""

from typing import Literal

from pydantic import Field

from seelo.schemas.common import CamelModel


class GeoCheckIn(CamelModel):
    url: str = Field(min_length=4, max_length=2048)


class GeoCheckItem(CamelModel):
    key: Literal["access", "text", "schema", "facts", "meta"]
    title: str
    points: int
    max: int
    status: Literal["pass", "partial", "fail", "unknown"]
    message: str


class GeoCheckOut(CamelModel):
    url: str
    platform: Literal["smartstore", "cafe24", "other"]
    # 본문까지 읽었으면 총점, 접근 항목만 확인했으면 null
    score: int | None
    grade: str | None
    items: list[GeoCheckItem]
    # 본문을 읽지 못한 이유(없으면 null). 화면에 그대로 보여 준다.
    unread_reason: str | None
    # 가입 후 스토어 연결에 쓸 스토어 주소 추정값
    store_url: str
