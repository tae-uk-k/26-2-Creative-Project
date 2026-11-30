import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "../src/app/router";
import { createRuntime, RuntimeProvider } from "../src/app/runtime";
import { machineReadable } from "../src/commerce/machine";
import { MachineInfo } from "../src/ui/MachineInfo";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});
// 서버 facts_section이 카페24에 만드는 모양: 표·출처·FAQ·접힌 원문·JSON-LD
const cafe24 = [
  "<p>기존 본문</p>",
  '<section data-seelo="product-facts"><h2>상품 정보</h2><p>벌꿀 500g. 원재료 아카시아꿀 100%</p>',
  "<h3>상품 사양</h3><dl>",
  "<dt>원재료</dt><dd>아카시아꿀 100% (출처: <cite>제조사 자료</cite>)</dd>",
  "<dt>원산지</dt><dd>국산 (출처: <cite>상품 본문</cite>)</dd></dl>",
  "<h3>사용·보관·주의</h3><dl><dt>보관 방법</dt><dd>실온 보관 (출처: <cite>판매자 답변</cite>)</dd></dl>",
  "<h3>자주 묻는 질문</h3><p>Q. 보관 방법은 어떻게 되나요?</p><p>A. 실온 보관</p>",
  "<details><summary>자료 원문 보기</summary><p><cite>제조사 자료</cite>: “아카시아꿀 100%”</p></details>",
  '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"벌꿀","additionalProperty":[{"@type":"PropertyValue","name":"원재료","value":"아카시아꿀 100%"},{"@type":"PropertyValue","name":"원산지","value":"국산"},{"@type":"PropertyValue","name":"보관 방법","value":"실온 보관"}]}</script>',
  "</section>",
].join("");
// 스마트스토어 모양: 표 대신 문단, 접힘·스크립트 없음
const smartstore =
  '<p>본문</p><section data-seelo="product-facts"><h2>상품 정보</h2><p>벌꿀 500g</p>' +
  "<h3>상품 사양</h3><p>원재료: 아카시아꿀 100% (출처: 제조사 자료)</p><p>원산지: 국산 (출처: 상품 본문)</p></section>";

describe("AI가 읽는 정보", () => {
  it("카페24 영역의 표·출처·질문·접힌 원문·JSON-LD를 센다", () => {
    const info = machineReadable(cafe24);
    expect(info).toMatchObject({
      table: true,
      rows: 3,
      sources: 3,
      faq: 1,
      folded: 1,
      jsonLdInvalid: false,
    });
    expect(info?.jsonLd?.properties).toBe(3);
    expect(info?.jsonLd?.text).toContain('"@type": "Product"');
  });
  it("스마트스토어 문단 영역과 seelo 영역이 없는 본문을 구분한다", () => {
    expect(machineReadable(smartstore)).toMatchObject({
      table: false,
      rows: 2,
      sources: 2,
      faq: 0,
      folded: 0,
      jsonLd: null,
    });
    expect(machineReadable("<p>기존 본문만 있음</p>")).toBeNull();
    const broken = cafe24.replace('"name":"벌꿀"', '"name":');
    expect(machineReadable(broken)?.jsonLdInvalid).toBe(true);
  });
  it("판매자에게는 쉬운 말 요약만, 운영자에게는 JSON-LD 원문까지 보여 준다", () => {
    render(<MachineInfo html={cafe24} platform="cafe24" />);
    expect(
      screen.getByText("표 3줄 · 출처 3개 · 접힌 원문 1개 · JSON-LD 넣음"),
    ).toBeDefined();
    expect(screen.getByText("넣음 · 속성 3개")).toBeDefined();
    expect(screen.queryByLabelText("JSON-LD 원문")).toBeNull();
    cleanup();
    render(<MachineInfo html={cafe24} platform="cafe24" showCode />);
    expect(screen.getByLabelText("JSON-LD 원문").textContent).toContain(
      "PropertyValue",
    );
    cleanup();
    render(<MachineInfo html={smartstore} platform="smartstore" />);
    expect(
      screen.getByText(
        "넣지 않음 · 스마트스토어가 스크립트를 지워 넣지 않습니다",
      ),
    ).toBeDefined();
    expect(screen.getByText('"이름: 값" 문단 2줄')).toBeDefined();
    // 카페24에 JSON-LD가 없을 때: 판매자에게는 쉬운 말, 운영자에게는 바꿀 설정 이름
    const without = cafe24.replace(/<script[\s\S]*?<\/script>/, "");
    cleanup();
    render(<MachineInfo html={without} platform="cafe24" />);
    expect(
      screen.getByText("넣지 않음 · 이 쇼핑몰에는 아직 넣지 않습니다"),
    ).toBeDefined();
    expect(screen.queryByText(/COMMERCE_JSON_LD/)).toBeNull();
    cleanup();
    render(<MachineInfo html={without} platform="cafe24" showCode />);
    expect(screen.getByText(/COMMERCE_JSON_LD/)).toBeDefined();
  });
  it("정비안 검토 화면의 상세설명 아래에 보인다", async () => {
    // 시연의 정비 완료 상품(보온병)은 서버 facts_section과 같은 모양의 seelo 영역을 가진다.
    const runtime = createRuntime("demo");
    const workspace = await runtime.gateway.workspace(1, 13);
    const plan = workspace.plans.find((item) =>
      item.changes.some((change) => change.proposed.includes("data-seelo")),
    );
    expect(plan).toBeDefined();
    render(
      <RuntimeProvider runtime={runtime}>
        <MemoryRouter
          initialEntries={[`/stores/1/products/13/plans/${plan?.id}`]}
        >
          <AppRoutes />
        </MemoryRouter>
      </RuntimeProvider>,
    );
    const item = await screen.findByRole("region", { name: "상세설명" });
    expect(within(item).getByText("AI가 읽는 정보")).toBeDefined();
    expect(within(item).getByText(/JSON-LD 없음/)).toBeDefined();
    // 판매자 시연 화면에는 JSON-LD 원문 칸이 없다.
    expect(within(item).queryByLabelText("JSON-LD 원문")).toBeNull();
    // 요약 줄만 있는 영역은 다른 항목(요약 설명)에는 붙지 않는다.
    const other = screen.queryByRole("region", { name: "요약 설명" });
    if (other) expect(within(other).queryByText("AI가 읽는 정보")).toBeNull();
  });
  it("AI 노출 보고서의 바뀐 내용에도 같은 요약이 붙는다", async () => {
    render(
      <RuntimeProvider runtime={createRuntime("demo")}>
        <MemoryRouter initialEntries={["/stores/1/products/13/report"]}>
          <AppRoutes />
        </MemoryRouter>
      </RuntimeProvider>,
    );
    const description = await screen.findByRole("region", {
      name: "상세설명",
    });
    expect(within(description).getByText("AI가 읽는 정보")).toBeDefined();
    expect(
      within(screen.getByRole("region", { name: "요약 설명" })).queryByText(
        "AI가 읽는 정보",
      ),
    ).toBeNull();
  });
});
