"""가입 전 무료 GEO 점검: 점수 계산(IO 없음)과 실제 읽기 흐름(가짜 웹 서버)."""

import pytest

from seelo.domain import geo_check as rules
from seelo.errors import AppError
from seelo.integrations.fake_web import FakeWebServer, fake_website
from seelo.services import geo_check

SHOP = "https://good-shop.example"
GOOD = (
    """<!doctype html><html lang="ko"><head>
<title>스테인리스 보온병 750mL</title>
<meta name="description" content="이중 진공 스테인리스 보온병">
<meta property="og:title" content="보온병"><meta property="og:description" content="750mL">
<meta property="og:image" content="https://good-shop.example/a.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product",
"name":"보온병","brand":{"@type":"Brand","name":"굿샵"},"description":"보온병",
"offers":{"@type":"Offer","price":"19000","priceCurrency":"KRW","availability":"https://schema.org/InStock"}}
</script></head><body><h1>스테인리스 보온병 750mL</h1>
<p>소재: 스테인리스 304. 용량 750mL. 원산지 대한민국. 사용 방법: 끓는 물로 예열하세요. KC 인증.</p>
<p>"""
    + "보온력이 좋은 보온병입니다. " * 120
    + """</p></body></html>"""
)
IMAGE_ONLY = (
    "<!doctype html><html><head><title>상품</title></head><body>"
    + '<img src="/d.jpg">' * 12
    + "<p>상세 이미지를 확인하세요</p></body></html>"
)


def test_good_page_scores_high() -> None:
    items = rules.score_page(rules.page_signals(GOOD))
    by_key = {item.key: item for item in items}
    assert by_key["text"].status == "pass"
    assert by_key["schema"].points == 20
    assert by_key["facts"].points == 20
    assert by_key["meta"].points == 15


def test_image_only_detail_is_flagged() -> None:
    items = {item.key: item for item in rules.score_page(rules.page_signals(IMAGE_ONLY))}
    assert items["text"].status == "fail"
    assert "이미지 12장" in items["text"].message
    assert items["schema"].status == "fail"
    assert items["facts"].points == 0


def test_robots_access_per_ai_agent() -> None:
    robots = "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n"
    result = rules.access("ok", robots, f"{SHOP}/p/1")
    assert result.blocked == ["ChatGPT 학습"]
    assert len(result.allowed) == len(rules.AI_AGENTS) - 1
    item = rules.score_access(result)
    assert item.status == "partial" and 0 < item.points < 25
    # robots.txt가 없으면(4xx) 모두 허용, 읽지 못하면 확인 못함
    assert rules.score_access(rules.access("robots_4xx", None, SHOP)).points == 25
    assert rules.score_access(rules.access("robots_error", None, SHOP)).status == "unknown"


def test_platform_and_store_url() -> None:
    url = "https://smartstore.naver.com/mystore/products/123"
    assert rules.platform_of(url) == "smartstore"
    assert geo_check.store_url(url) == "https://smartstore.naver.com/mystore"
    assert rules.platform_of("https://abc.cafe24.com/product/a/1/") == "cafe24"
    assert geo_check.store_url("https://abc.cafe24.com/product/a/1/") == "https://abc.cafe24.com"
    assert rules.platform_of("https://my-mall.co.kr/p/1") == "other"


async def test_check_reads_page_and_scores() -> None:
    server = FakeWebServer()
    server.robots(SHOP, "User-agent: *\nAllow: /\n")
    server.html(f"{SHOP}/p/1", GOOD)
    result = await geo_check.check(fake_website(server), "good-shop.example/p/1")
    assert result["url"] == f"{SHOP}/p/1"
    assert result["score"] == 100
    assert result["grade"] == "AI가 읽기 좋은 상태예요"
    assert result["unread_reason"] is None
    assert [item["key"] for item in result["items"]] == ["access", "text", "schema", "facts", "meta"]


async def test_check_respects_robots_and_skips_body() -> None:
    server = FakeWebServer()
    server.robots(SHOP, "User-agent: *\nDisallow: /\n")
    server.html(f"{SHOP}/p/1", GOOD)
    result = await geo_check.check(fake_website(server), f"{SHOP}/p/1")
    assert result["score"] is None
    assert "robots.txt" in result["unread_reason"]
    assert server.body_requests() == []
    assert result["items"][0]["status"] == "fail"
    assert all(item["status"] == "unknown" for item in result["items"][1:])


async def test_smartstore_checks_access_only() -> None:
    server = FakeWebServer()
    robots = "User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /\n"
    server.robots("https://smartstore.naver.com", robots)
    result = await geo_check.check(fake_website(server), "https://smartstore.naver.com/mystore/products/1")
    assert result["platform"] == "smartstore"
    assert result["score"] is None
    assert "스마트스토어" in result["unread_reason"]
    assert server.body_requests() == []


async def test_private_address_is_rejected() -> None:
    server = FakeWebServer()
    with pytest.raises(AppError) as e:
        await geo_check.check(fake_website(server), "http://localhost/admin")
    assert e.value.code == "GEO_CHECK_URL"
    assert server.seen == []


async def test_response_matches_api_contract() -> None:
    """통합 테스트(API)와 같은 입력. 응답 모델로 바꾸면 camelCase 키가 된다."""
    from seelo.schemas.geo_check import GeoCheckOut

    page = """<!doctype html><html><head><title>보온병</title>
<meta name="description" content="보온병"></head>
<body><p>소재: 스테인리스. 용량 750mL. 원산지 대한민국.</p></body></html>"""
    server = FakeWebServer()
    server.robots(SHOP, "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n")
    server.html(f"{SHOP}/p/1", page)
    out = GeoCheckOut.model_validate(await geo_check.check(fake_website(server), f"{SHOP}/p/1"))
    body = out.model_dump(by_alias=True)
    assert body["platform"] == "other"
    assert body["storeUrl"] == SHOP and body["unreadReason"] is None
    assert 0 < body["score"] < 100
    assert body["items"][0]["status"] == "partial"
    assert "ChatGPT 학습" in body["items"][0]["message"]
