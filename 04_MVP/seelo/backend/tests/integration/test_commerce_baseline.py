"""정비 전 AI 답변 진단 자동 실행(C-13) 통합 시험. 실제 PostgreSQL·Procrastinate 워커, AI는 시험 대역."""

from types import SimpleNamespace

import pytest
from sqlalchemy import select

from seelo.config import get_settings
from seelo.models.commerce import CommerceJob
from seelo.schemas.commerce import DraftQuery, MeasureDraft
from tests.integration.test_commerce import browser_world, drain_commerce, world
from tests.support import login, make_user

pytestmark = pytest.mark.usefixtures("fake_mailer")

GOOD = [
    DraftQuery(family="condition", question="면 100% 소재의 기본 셔츠를 찾고 있어."),
    DraftQuery(family="situation", question="출근할 때 입기 좋은 통기성 좋은 셔츠를 찾고 있어."),
    DraftQuery(family="compare", question="여름에 세탁이 쉬운 셔츠를 고르고 싶어."),
]
# 상품명·스토어 이름·모델명이 들어간 질문은 서버가 버린다.
BAD = [
    DraftQuery(family="category", question="시험 셔츠 같은 셔츠를 추천해줘."),
    DraftQuery(family="category", question="시험몰에서 파는 셔츠를 찾아줘."),
    DraftQuery(family="need", question="A-100 모델 셔츠를 찾고 있어."),
]


def ai(monkeypatch, drafts, *, answer="1. 시험 셔츠 - 시험몰\n2. 다른 셔츠"):
    """질문 초안(structured)과 측정 답변(web_answer)을 대신한다. 부른 프롬프트를 모은다."""
    from seelo.services import commerce_baseline, commerce_measure

    calls = SimpleNamespace(draft=[], web=[])

    async def structured(prompt, output_schema, *, model):
        assert output_schema is MeasureDraft
        calls.draft.append(prompt)
        made = drafts[min(len(calls.draft), len(drafts)) - 1]
        return SimpleNamespace(parsed=MeasureDraft(queries=made), model_id=model)

    async def web_answer(prompt, *, model):
        calls.web.append((prompt, model))
        return SimpleNamespace(text=answer, sources=[], model_id=model)

    clients = SimpleNamespace(
        openai=SimpleNamespace(structured=structured, web_answer=web_answer),
        gemini=SimpleNamespace(web_answer=web_answer),
    )
    monkeypatch.setattr(commerce_baseline, "get_clients", lambda: clients)
    monkeypatch.setattr(commerce_measure, "get_clients", lambda: clients)
    return calls


def configure(monkeypatch, *, gemini="m-gemini", per_shop=5):
    s = get_settings()
    monkeypatch.setattr(s, "commerce_auto_prepare", False)
    monkeypatch.setattr(s, "openai_plan_model", "m-plan")
    monkeypatch.setattr(s, "openai_measure_model", "m-openai")
    monkeypatch.setattr(s, "gemini_measure_model", gemini)
    monkeypatch.setattr(s, "commerce_auto_measure_products_per_shop", per_shop)


async def summary_of(client, shop_id, product_id):
    page = (await client.get(f"/api/commerce/shops/{shop_id}/products")).json()
    return next(item for item in page["products"] if item["id"] == product_id)["summary"]["measure"]


async def test_collect_generates_natural_questions_and_runs_baseline(client, db, monkeypatch, queue_app):
    # 시험 세계를 만들 때의 원본 등록에서는 자동 진단을 켜지 않는다. 위임 브라우저 수집부터 본다.
    w = await browser_world(client, db, monkeypatch, runner="worker")
    configure(monkeypatch)
    calls = ai(monkeypatch, [[*BAD, GOOD[0]], GOOD])
    queued = await client.post(f"/api/commerce/shops/{w.shop_id}/products/import", json={"externalId": "123"})
    assert queued.status_code == 202, queued.text
    await drain_commerce(queue_app, db)
    job = (await client.get(f"/api/commerce/jobs/{queued.json()['job']['id']}")).json()
    product_id = job["result"]["productId"]
    product = (await client.get(f"/api/commerce/products/{product_id}")).json()
    # 수집 직후에는 회차가 없다. 준비 작업으로 '측정 준비 중'을 보여 준다.
    assert product["baselineJob"]["status"] == "queued" and product["baselineJob"]["kind"] == "measure"
    measure = await summary_of(client, w.shop_id, product_id)
    assert measure["runs"] == 0 and measure["setup"]["status"] == "queued"

    await drain_commerce(queue_app, db, queues=("plan",))
    product = (await client.get(f"/api/commerce/products/{product_id}")).json()
    assert product["baselineJob"]["status"] == "succeeded", product["baselineJob"]
    # 첫 초안은 이름·모델이 든 질문을 빼면 1개만 남았다.
    # 두 번째 초안에서 채웠고, 거른 질문을 다시 쓰지 말라고 알렸다.
    assert len(calls.draft) == 2 and "시험몰에서 파는 셔츠" in calls.draft[1]
    sets = (await client.get(f"/api/commerce/products/{product_id}/measure-sets")).json()["sets"]
    assert len(sets) == 1 and sets[0]["name"] == "정비 전 자동 진단"
    questions = [q["question"] for q in sets[0]["queries"]]
    assert questions == [q.question for q in GOOD]
    assert [q["id"] for q in sets[0]["queries"]] == ["A01", "A02", "A03"]
    assert sets[0]["targets"] == {
        "names": ["시험 셔츠"],
        "urls": ["https://demo.cafe24.com/product/detail.html?product_no=123"],
    }
    runs = (await client.get(f"/api/commerce/products/{product_id}/measure-runs")).json()["runs"]
    assert sorted(r["condition"]["provider"] for r in runs) == ["gemini", "openai"]
    assert {(r["label"], r["condition"]["repeats"], r["planId"]) for r in runs} == {("B0", 5, None)}
    assert (await summary_of(client, w.shop_id, product_id))["latestStatus"] == "queued"

    await drain_commerce(queue_app, db, queues=("ai_openai", "ai_gemini"))
    runs = (await client.get(f"/api/commerce/products/{product_id}/measure-runs")).json()["runs"]
    assert {r["status"] for r in runs} == {"completed"}
    assert all(r["summary"]["totals"]["rates"]["identified"] == 1 for r in runs)
    # 질문 3개 × 5회 × 공급자 2개. 측정 프롬프트에도 대상 이름·주소가 없다.
    assert len(calls.web) == 30 and not any("시험 셔츠" in p or "cafe24.com" in p for p, _ in calls.web)
    measure = await summary_of(client, w.shop_id, product_id)
    assert measure["baseline"] is True and measure["setup"]["status"] == "succeeded"

    # 같은 상품을 다시 불러와도 자동 진단을 또 하지 않는다(상품당 1회).
    again = await client.post(f"/api/commerce/shops/{w.shop_id}/products/import", json={"externalId": "123"})
    assert again.status_code == 202
    await drain_commerce(queue_app, db)
    baseline_jobs = await db.scalars(
        select(CommerceJob).where(CommerceJob.dedupe_key == f"baseline:{product_id}")
    )
    assert len(list(baseline_jobs)) == 1


async def test_shop_limit_missing_provider_and_failed_draft(client, db, monkeypatch, queue_app):
    configure(monkeypatch, gemini="", per_shop=1)
    calls = ai(monkeypatch, [BAD])
    w = await world(client, db, monkeypatch)
    first = w.product["id"]
    await drain_commerce(queue_app, db, queues=("plan",))
    # 질문 초안이 모두 걸러지면 측정하지 않고 실패로 남긴다. 실패는 상품당·스토어당 횟수에 넣지 않는다.
    product = (await client.get(f"/api/commerce/products/{first}")).json()
    assert product["baselineJob"]["status"] == "failed"
    assert product["baselineJob"]["errorCode"] == "measure_draft_insufficient" and len(calls.draft) == 2
    assert (await client.get(f"/api/commerce/products/{first}/measure-sets")).json()["sets"] == []

    calls = ai(monkeypatch, [GOOD])
    second = await client.post(f"/api/commerce/shops/{w.shop_id}/products/import", json={"externalId": "124"})
    assert second.status_code == 201, second.text
    await drain_commerce(queue_app, db, queues=("plan",))
    second_id = second.json()["id"]
    detail = (await client.get(f"/api/commerce/products/{second_id}")).json()
    assert detail["baselineJob"]["status"] == "succeeded", detail["baselineJob"]
    # Gemini 모델이 비어 있으면 OpenAI만 측정한다.
    runs = (await client.get(f"/api/commerce/products/{second_id}/measure-runs")).json()["runs"]
    assert [r["condition"]["provider"] for r in runs] == ["openai"]

    # 스토어 상한(1개)을 채웠다. 세 번째 상품은 자동 진단을 등록하지 않는다.
    third = await client.post(f"/api/commerce/shops/{w.shop_id}/products/import", json={"externalId": "125"})
    assert third.status_code == 201
    third_id = third.json()["id"]
    assert (await client.get(f"/api/commerce/products/{third_id}")).json()["baselineJob"] is None
    assert (await summary_of(client, w.shop_id, third_id))["setup"] is None
    # 운영자 수동 측정은 상한과 상관없이 할 수 있다.
    manual = await client.post(
        f"/api/commerce/products/{third_id}/measure-sets",
        json={"name": "수동", "queries": [{"id": "G01", "question": "면 셔츠를 찾아줘."}]},
    )
    assert manual.status_code == 201


async def test_operator_draft_is_admin_only_and_not_saved(client, db, monkeypatch, queue_app):
    configure(monkeypatch)
    monkeypatch.setattr(get_settings(), "commerce_auto_measure", False)
    ai(monkeypatch, [[*BAD, *GOOD]])
    w = await world(client, db, monkeypatch)
    url = f"/api/commerce/products/{w.product['id']}/measure-sets/draft"
    assert (await client.post(url)).status_code == 403
    admin = await make_user(db, "commerce-draft-admin@seelo.test")
    admin.role = "admin"
    await db.commit()
    await login(client, admin.email)
    draft = await client.post(url)
    assert draft.status_code == 200, draft.text
    body = draft.json()
    assert [q["question"] for q in body["queries"]] == [q.question for q in GOOD]
    assert body["targetNames"] == ["시험 셔츠"] and body["targetUrls"][0].endswith("product_no=123")
    # 초안은 저장하지 않는다. 자동 진단을 끈 상태라 준비 작업도 없다.
    sets = (await client.get(f"/api/commerce/products/{w.product['id']}/measure-sets")).json()["sets"]
    assert sets == []
    assert (await client.get(f"/api/commerce/products/{w.product['id']}")).json()["baselineJob"] is None
