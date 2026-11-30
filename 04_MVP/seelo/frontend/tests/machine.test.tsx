import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "../src/app/router";
import { createRuntime, RuntimeProvider } from "../src/app/runtime";
import {
  changeBrief,
  machineReadable,
  metaOnly,
} from "../src/commerce/machine";
import { DiffView } from "../src/ui/DiffView";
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
    // 판매자: 항목별 숫자와 있다·없다만 보인다.
    const row = (term: string) =>
      screen.getByText(term).closest("div")?.querySelector("dd")?.textContent;
    render(<MachineInfo html={cafe24} platform="cafe24" />);
    expect(screen.getByText("AI가 읽는 정보")).toBeDefined();
    expect(row("사양 표")).toBe("3줄");
    expect(row("출처 표시")).toBe("3개");
    expect(row("자주 묻는 질문")).toBe("1개");
    expect(row("접어 둔 자료 원문")).toBe("1개");
    expect(row("구조화 데이터 (JSON-LD)")).toBe("3개 항목");
    expect(screen.queryByLabelText("JSON-LD 원문")).toBeNull();
    cleanup();
    render(<MachineInfo html={cafe24} platform="cafe24" showCode />);
    expect(screen.getByLabelText("JSON-LD 원문").textContent).toContain(
      "PropertyValue",
    );
    cleanup();
    render(<MachineInfo html={smartstore} platform="smartstore" />);
    expect(row("사양 목록")).toBe("2줄");
    expect(row("구조화 데이터 (JSON-LD)")).toBe("없음");
    expect(screen.queryByText("자주 묻는 질문")).toBeNull();
    // 운영자에게만 없는 이유와 설정 이름을 보인다.
    const without = cafe24.replace(/<script[\s\S]*?<\/script>/, "");
    cleanup();
    render(<MachineInfo html={without} platform="cafe24" />);
    expect(row("구조화 데이터 (JSON-LD)")).toBe("없음");
    expect(screen.queryByText(/COMMERCE_JSON_LD/)).toBeNull();
    cleanup();
    render(<MachineInfo html={without} platform="cafe24" showCode />);
    expect(screen.getByText(/COMMERCE_JSON_LD/)).toBeDefined();
    cleanup();
    render(<MachineInfo html={smartstore} platform="smartstore" showCode />);
    expect(row("구조화 데이터 (JSON-LD)")).toBe(
      "스마트스토어는 넣을 수 없어요",
    );
  });
  it("바뀌는 항목마다 무엇이 들어가는지 짧게 말한다", () => {
    expect(
      changeBrief({
        field: "description",
        before: "<p>본문</p>",
        proposed: cafe24,
      }),
    ).toBe("상품 정보 3줄 추가");
    expect(
      changeBrief({
        field: "seo.meta_description",
        before: "",
        proposed: "벌꿀",
      }),
    ).toBe("빈칸을 채워요");
    expect(
      changeBrief({
        field: "summary_description",
        before: "옛 요약",
        proposed: "새 요약",
      }),
    ).toBe("내용을 고쳐요");
    expect(metaOnly("seo.meta_title")).toBe(true);
    expect(metaOnly("summary_description")).toBe(false);
  });
  it("끝에 덧붙는 여러 줄은 줄마다 상자를 씌우지 않고 한 덩어리로 보여 준다", () => {
    const { container } = render(
      <DiffView before="<p>기존 본문</p>" after={cafe24} />,
    );
    const added = container.querySelectorAll("ins");
    expect(added).toHaveLength(1);
    expect(added[0].textContent?.startsWith("상품 정보")).toBe(true);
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
    expect(within(item).getByText("사양 4줄, 출처 4개")).toBeDefined();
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
