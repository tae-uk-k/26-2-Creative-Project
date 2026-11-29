"""가입 전 무료 GEO 점검 실행. 상품 페이지 한 장과 robots.txt만 읽는다.

- 내부망·사설 주소는 읽지 않는다(HttpWebsiteFetcher의 공인 주소 검사).
- seelo도 robots.txt를 따른다. SeeloBot이 막혀 있으면 본문을 읽지 않고 접근 항목만 보여 준다.
- 결과는 저장하지 않는다.
"""

from dataclasses import asdict
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

import structlog

from seelo.domain import geo_check as rules
from seelo.errors import AppError
from seelo.integrations.website import ROBOTS_AGENT, HttpWebsiteFetcher, WebsiteError

log = structlog.get_logger()

_UNREAD = {
    "robots_disallowed": "이 쇼핑몰은 robots.txt로 외부 수집을 막고 있어서 seelo도 본문을 읽지 않았어요.",
    "http_error": "상품 페이지를 열지 못했어요. 주소를 확인해 주세요.",
    "not_html": "상품 페이지가 아니에요. 상품 상세 주소를 넣어 주세요.",
    "too_large": "페이지가 너무 커서 읽지 못했어요.",
    "timeout": "페이지가 늦게 응답해 읽지 못했어요.",
    "connect_error": "페이지에 연결하지 못했어요.",
    "too_many_redirects": "주소가 여러 번 다른 곳으로 옮겨 가서 읽지 못했어요.",
}
_SMARTSTORE_UNREAD = (
    "네이버가 스마트스토어 전체에서 구글 외 수집기를 막고 있어 seelo도 본문을 읽지 않았어요. "
    "가입하고 스토어를 연결하면 상품 정보를 확인해요."
)


def normalize(url: str) -> str:
    value = url.strip()
    if "://" not in value:
        value = f"https://{value}"
    parts = urlsplit(value)
    if parts.scheme not in ("http", "https") or not parts.hostname or "." not in parts.hostname:
        raise AppError("GEO_CHECK_URL")
    return value


def store_url(url: str) -> str:
    """상품 주소에서 스토어 주소를 추정한다. 스마트스토어는 /{스토어}까지, 그 밖은 도메인까지."""
    parts = urlsplit(url)
    if rules.platform_of(url) == "smartstore":
        first = next((p for p in parts.path.split("/") if p), "")
        return f"https://{parts.hostname}/{first}" if first else f"https://{parts.hostname}"
    return f"{parts.scheme}://{parts.netloc}"


def _seelo_allowed(reason: str, robots: str | None, url: str) -> bool:
    """robots.txt를 한 번만 받아 SeeloBot 허용 여부도 본다(robots_allows와 같은 규칙)."""
    if reason in ("robots_unavailable", "robots_4xx"):
        return True
    if robots is None:
        return False
    parser = RobotFileParser()
    parser.parse(robots.splitlines())
    return parser.can_fetch(ROBOTS_AGENT, url)


async def check(fetcher: HttpWebsiteFetcher, raw_url: str) -> dict:
    url = normalize(raw_url)
    platform = rules.platform_of(url)
    reason, robots = await fetcher.robots_text(url)
    if reason == "blocked_host":
        raise AppError("GEO_CHECK_URL")
    access_item = rules.score_access(rules.access(reason, robots, url))
    unread: str | None = None
    items = [access_item]
    if platform == "smartstore":
        unread = _SMARTSTORE_UNREAD
    elif not _seelo_allowed(reason, robots, url):
        unread = _UNREAD["robots_disallowed"]
    else:
        try:
            page = await fetcher.fetch(url)
        except WebsiteError as e:
            if e.reason == "blocked_host":
                raise AppError("GEO_CHECK_URL") from e
            unread = _UNREAD.get(e.reason, "페이지를 읽지 못했어요.")
            log.info("geo_check_unread", reason=e.reason, status=e.status)
        else:
            if platform == "other" and rules.looks_cafe24(page.html):
                platform = "cafe24"
            items += rules.score_page(rules.page_signals(page.html))
    if unread is not None:
        items += rules.unread_items("본문을 읽지 못해 확인하지 못했어요.")
        score: int | None = None
    else:
        score = sum(item.points for item in items)
    return {
        "url": url,
        "platform": platform,
        "score": score,
        "grade": rules.grade(score) if score is not None else None,
        "items": [asdict(item) for item in items],
        "unread_reason": unread,
        "store_url": store_url(url),
    }
