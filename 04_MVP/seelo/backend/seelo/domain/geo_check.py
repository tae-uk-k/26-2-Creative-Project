"""가입 전 무료 GEO 점검(랜딩 '무료 진단받기'). IO 없음.

AI가 상품 페이지를 읽을 수 있는지를 코드로만 본다. AI API는 부르지 않는다.
실제 AI 답변에 상품이 나오는지는 가입·스토어 연결 뒤 AI 노출 진단에서 본다.

점수(100점): AI 수집기 접근 25, 읽을 수 있는 글 20, 구조화 데이터 20, 핵심 상품 정보 20, 메타 정보 15.
본문을 읽지 못하면(robots 금지·오류) 본문 항목은 '확인 못함'이고 총점을 내지 않는다.
"""

import json
import re
from dataclasses import dataclass, field
from typing import Literal
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

from selectolax.lexbor import LexborHTMLParser as HTMLParser

Platform = Literal["smartstore", "cafe24", "other"]
Status = Literal["pass", "partial", "fail", "unknown"]

# (robots.txt 이름, 화면 이름). AI 검색·답변에 쓰이는 대표 수집기.
AI_AGENTS: tuple[tuple[str, str], ...] = (
    ("GPTBot", "ChatGPT 학습"),
    ("OAI-SearchBot", "ChatGPT 검색"),
    ("ChatGPT-User", "ChatGPT 대화 중 열람"),
    ("Google-Extended", "Gemini"),
    ("PerplexityBot", "Perplexity"),
    ("ClaudeBot", "Claude"),
)
_SPACE = re.compile(r"\s+")
# 상품 정보 묶음: AI가 조건 질문(소재·크기 등)에 답하려면 글로 적혀 있어야 한다.
FACT_GROUPS: tuple[tuple[str, str, re.Pattern[str]], ...] = (
    ("material", "소재·성분", re.compile(r"소재|재질|성분|원료|원재료|혼용")),
    ("size", "크기·용량", re.compile(r"크기|사이즈|용량|중량|규격|치수|\d+\s?(?:ml|mL|L|kg|g|cm|mm)")),
    ("origin", "원산지·제조", re.compile(r"원산지|제조국|제조사|제조원|생산지")),
    ("care", "사용·관리법", re.compile(r"사용\s?방법|사용법|세탁|보관|관리\s?방법|주의\s?사항")),
    ("cert", "인증·표시", re.compile(r"KC|인증|품질\s?보증|식품\s?유형|전기\s?용품|정격")),
)


@dataclass
class Access:
    checked: bool
    allowed: list[str] = field(default_factory=list)
    blocked: list[str] = field(default_factory=list)


@dataclass
class PageSignals:
    title: str
    description: str
    og_title: bool
    og_description: bool
    og_image: bool
    text_length: int
    image_count: int
    product_jsonld: bool
    product_fields: list[str]
    facts: list[str]


def platform_of(url: str) -> Platform:
    host = (urlsplit(url).hostname or "").lower()
    if host in ("smartstore.naver.com", "m.smartstore.naver.com", "brand.naver.com", "m.brand.naver.com"):
        return "smartstore"
    if host.endswith(".cafe24.com") or host.endswith(".cafe24shop.com"):
        return "cafe24"
    return "other"


def looks_cafe24(html: str) -> bool:
    """자체 도메인을 쓰는 카페24 몰. 카페24 화면 틀의 흔적으로 본다."""
    return bool(re.search(r"cafe24|EC_FRONT|ec-base|/web/upload/", html, re.IGNORECASE))


def access(reason: str, robots: str | None, url: str) -> Access:
    """robots.txt 규칙으로 AI 수집기별 허용 여부. 없으면(4xx) 모두 허용, 읽지 못하면 확인 못함."""
    names = [label for _, label in AI_AGENTS]
    if reason in ("robots_4xx", "robots_unavailable"):
        return Access(True, allowed=names)
    if robots is None:
        return Access(False)
    parser = RobotFileParser()
    parser.parse(robots.splitlines())
    result = Access(True)
    for agent, label in AI_AGENTS:
        (result.allowed if parser.can_fetch(agent, url) else result.blocked).append(label)
    return result


def _jsonld_products(tree: HTMLParser) -> list[dict]:
    found: list[dict] = []

    def walk(value: object) -> None:
        if isinstance(value, list):
            for item in value:
                walk(item)
        elif isinstance(value, dict):
            kind = value.get("@type")
            kinds = kind if isinstance(kind, list) else [kind]
            if "Product" in kinds:
                found.append(value)
            for key in ("@graph", "mainEntity", "itemListElement"):
                if key in value:
                    walk(value[key])

    for node in tree.css('script[type="application/ld+json"]'):
        try:
            walk(json.loads(node.text() or ""))
        except ValueError:
            continue
    return found


def page_signals(html: str) -> PageSignals:
    tree = HTMLParser(html)

    def meta(selector: str) -> str:
        node = tree.css_first(selector)
        return _SPACE.sub(" ", (node.attributes.get("content") or "") if node else "").strip()

    title_node = tree.css_first("title")
    title = _SPACE.sub(" ", title_node.text() if title_node else "").strip()
    products = _jsonld_products(tree)
    fields: list[str] = []
    if products:
        item = products[0]
        offers = item.get("offers")
        offer = (offers[0] if isinstance(offers, list) and offers else offers) or {}
        if item.get("name"):
            fields.append("name")
        if isinstance(offer, dict) and (offer.get("price") or offer.get("lowPrice")):
            fields.append("price")
        if item.get("brand"):
            fields.append("brand")
        if isinstance(offer, dict) and offer.get("availability"):
            fields.append("availability")
        if item.get("description"):
            fields.append("description")
    image_count = len(tree.css("img"))
    for node in tree.css("script, style, noscript, template"):
        node.decompose()
    root = tree.body or tree.root
    text = _SPACE.sub(" ", root.text(separator=" ") if root is not None else "").strip()
    return PageSignals(
        title=title,
        description=meta('meta[name="description"]'),
        og_title=bool(meta('meta[property="og:title"]')),
        og_description=bool(meta('meta[property="og:description"]')),
        og_image=bool(meta('meta[property="og:image"]')),
        text_length=len(text),
        image_count=image_count,
        product_jsonld=bool(products),
        product_fields=fields,
        facts=[key for key, _, pattern in FACT_GROUPS if pattern.search(text)],
    )


@dataclass
class Item:
    key: str
    title: str
    points: int
    max: int
    status: Status
    message: str


def _status(points: int, maximum: int) -> Status:
    if points >= maximum:
        return "pass"
    return "partial" if points > 0 else "fail"


def score_access(result: Access) -> Item:
    if not result.checked:
        return Item("access", "AI 수집기 접근", 0, 25, "unknown", "robots.txt를 읽지 못해 확인하지 못했어요.")
    total = len(AI_AGENTS)
    points = round(25 * len(result.allowed) / total)
    if not result.blocked:
        message = "ChatGPT·Gemini 등 AI 수집기가 페이지를 읽을 수 있어요."
    elif not result.allowed:
        message = f"AI 수집기 {total}종을 모두 막고 있어요: {', '.join(result.blocked)}."
    else:
        message = f"일부 AI 수집기를 막고 있어요: {', '.join(result.blocked)}."
    return Item("access", "AI 수집기 접근", points, 25, _status(points, 25), message)


def score_page(page: PageSignals) -> list[Item]:
    items: list[Item] = []
    # 읽을 수 있는 글
    length = page.text_length
    points = 20 if length >= 1500 else 12 if length >= 600 else 5 if length >= 200 else 0
    if points == 20:
        message = f"코드를 실행하지 않아도 글 {length:,}자를 읽을 수 있어요."
    elif page.image_count >= 8 and length < 600:
        message = (
            f"이미지 {page.image_count}장에 비해 글이 {length:,}자뿐이에요. "
            "AI는 이미지 속 글을 잘 읽지 못해요."
        )
    else:
        message = f"AI가 읽을 수 있는 글이 {length:,}자예요. 상품 설명을 글로 더 적으면 좋아요."
    items.append(Item("text", "읽을 수 있는 글", points, 20, _status(points, 20), message))
    # 구조화 데이터
    weights = {"name": 2, "price": 4, "brand": 2, "availability": 1, "description": 1}
    points = (10 + sum(weights[f] for f in page.product_fields)) if page.product_jsonld else 0
    missing = [f for f in ("price", "brand") if f not in page.product_fields]
    if not page.product_jsonld:
        message = "상품 구조화 데이터(JSON-LD Product)가 없어요. AI가 상품명·가격을 정확히 집기 어려워요."
    elif missing:
        labels = {"price": "가격", "brand": "브랜드"}
        message = f"상품 구조화 데이터가 있지만 {'·'.join(labels[f] for f in missing)}이 빠졌어요."
    else:
        message = "상품 구조화 데이터에 이름·가격·브랜드가 있어요."
    items.append(Item("schema", "구조화 데이터", points, 20, _status(points, 20), message))
    # 핵심 상품 정보
    points = 4 * len(page.facts)
    found = [label for key, label, _ in FACT_GROUPS if key in page.facts]
    lacking = [label for key, label, _ in FACT_GROUPS if key not in page.facts]
    if not lacking:
        message = "소재·크기·원산지·사용법·인증 정보가 모두 글로 있어요."
    elif not found:
        message = "소재·크기·원산지 같은 상품 정보가 글로 보이지 않아요."
    else:
        message = f"글로 적힌 정보: {', '.join(found)}. 빠진 정보: {', '.join(lacking)}."
    items.append(Item("facts", "핵심 상품 정보", points, 20, _status(points, 20), message))
    # 메타 정보
    points = (
        (4 if page.title else 0)
        + (5 if page.description else 0)
        + (3 if page.og_title and page.og_description else 0)
        + (3 if page.og_image else 0)
    )
    lacking_meta = [
        name
        for name, ok in (
            ("제목", page.title),
            ("설명", page.description),
            ("공유 제목·설명", page.og_title and page.og_description),
            ("공유 이미지", page.og_image),
        )
        if not ok
    ]
    message = (
        "제목·설명·공유 정보가 모두 있어요."
        if not lacking_meta
        else f"빠진 메타 정보: {', '.join(lacking_meta)}."
    )
    items.append(Item("meta", "메타 정보", points, 15, _status(points, 15), message))
    return items


def unread_items(reason_message: str) -> list[Item]:
    return [
        Item(key, title, 0, maximum, "unknown", reason_message)
        for key, title, maximum in (
            ("text", "읽을 수 있는 글", 20),
            ("schema", "구조화 데이터", 20),
            ("facts", "핵심 상품 정보", 20),
            ("meta", "메타 정보", 15),
        )
    ]


def grade(total: int) -> str:
    if total >= 80:
        return "AI가 읽기 좋은 상태예요"
    if total >= 50:
        return "AI가 일부만 읽을 수 있어요"
    return "AI가 읽기 어려운 상태예요"
