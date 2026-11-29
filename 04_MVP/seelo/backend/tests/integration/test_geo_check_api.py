"""가입 전 무료 GEO 점검 API: 로그인 없이 쓰고, IP마다 분당 5번까지."""

import dataclasses
from collections.abc import Iterator

import httpx
import pytest

from seelo.integrations.fake_web import FakeWebServer, fake_website

SHOP = "https://good-shop.example"
PAGE = """<!doctype html><html><head><title>보온병</title>
<meta name="description" content="보온병"></head>
<body><p>소재: 스테인리스. 용량 750mL. 원산지 대한민국.</p></body></html>"""


@pytest.fixture
def geo_site() -> Iterator[FakeWebServer]:
    from seelo.integrations import get_clients, set_clients

    server = FakeWebServer()
    server.robots(SHOP, "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n")
    server.html(f"{SHOP}/p/1", PAGE)
    set_clients(dataclasses.replace(get_clients(), website=fake_website(server)))
    yield server
    set_clients(None)


async def test_anonymous_check_returns_score(client: httpx.AsyncClient, geo_site: FakeWebServer) -> None:
    res = await client.post("/api/geo-check", json={"url": f"{SHOP}/p/1"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["platform"] == "other"
    assert isinstance(body["score"], int) and 0 < body["score"] < 100
    assert body["storeUrl"] == SHOP
    assert body["unreadReason"] is None
    access = body["items"][0]
    assert access["key"] == "access" and access["status"] == "partial"
    assert "ChatGPT 학습" in access["message"]


@pytest.mark.usefixtures("frozen_time")
async def test_rate_limit_and_private_address(client: httpx.AsyncClient, geo_site: FakeWebServer) -> None:
    bad = await client.post("/api/geo-check", json={"url": "http://localhost/admin"})
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "GEO_CHECK_URL"
    for _ in range(4):
        assert (await client.post("/api/geo-check", json={"url": f"{SHOP}/p/1"})).status_code == 200
    limited = await client.post("/api/geo-check", json={"url": f"{SHOP}/p/1"})
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMITED"
