import type { Platform } from "./schemas";

// 정비안이 상세 설명에 넣는 seelo 영역에서 AI·검색엔진이 읽는 구조를 센다.
// 사람이 읽는 글로 바꾸면 사라지는 표·출처·접힘 영역·구조화 데이터(JSON-LD)를 따로 보여 주기 위한 것이다.
// DOMParser 문서는 스크립트를 실행하지 않고 이미지도 불러오지 않는다.
export type MachineReadable = {
  table: boolean;
  rows: number;
  sources: number;
  faq: number;
  folded: number;
  jsonLd: { properties: number; text: string } | null;
  jsonLdInvalid: boolean;
};

export function machineReadable(html: string): MachineReadable | null {
  if (!html.includes("data-seelo")) return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const section = doc.querySelector('section[data-seelo="product-facts"]');
  if (!section) return null;
  const outsideFold = (node: Element) => !node.closest("details");
  const table = section.querySelector("dl") !== null;
  // 표는 dt 한 줄이 사실 하나다. 스마트스토어는 표 대신 "이름: 값 (출처: …)" 문단을 쓴다.
  const rows = table
    ? section.querySelectorAll("dt").length
    : [...section.querySelectorAll("p")].filter(
        (node) => outsideFold(node) && node.textContent?.includes("(출처:"),
      ).length;
  const sources = [...section.querySelectorAll("dd, p")].filter(
    (node) => outsideFold(node) && node.textContent?.includes("(출처:"),
  ).length;
  const faq = [...section.querySelectorAll("p")].filter((node) =>
    node.textContent?.trim().startsWith("Q."),
  ).length;
  const folded = section.querySelectorAll("details p").length;
  const script = section.querySelector('script[type="application/ld+json"]');
  let jsonLd: MachineReadable["jsonLd"] = null;
  let jsonLdInvalid = false;
  if (script) {
    try {
      const data = JSON.parse(script.textContent ?? "") as {
        additionalProperty?: unknown[];
      };
      jsonLd = {
        properties: Array.isArray(data.additionalProperty)
          ? data.additionalProperty.length
          : 0,
        text: JSON.stringify(data, null, 2),
      };
    } catch {
      jsonLdInvalid = true;
    }
  }
  return { table, rows, sources, faq, folded, jsonLd, jsonLdInvalid };
}

// 구조화 데이터(JSON-LD) 칸의 값. 서버 규칙(facts_section)과 같은 조건이다.
// 판매자에게는 있다·없다만 보인다. 운영자에게만 없는 이유와 설정 이름을 보인다.
export function jsonLdValue(
  info: MachineReadable,
  platform: Platform,
  operator = false,
): string {
  if (info.jsonLd) return `${info.jsonLd.properties}개 항목`;
  if (info.jsonLdInvalid) return operator ? "형식 오류" : "확인 중이에요";
  if (!operator) return "없음";
  return platform === "smartstore"
    ? "스마트스토어는 넣을 수 없어요"
    : "꺼져 있어요 (COMMERCE_JSON_LD)";
}

// 상품 페이지에는 보이지 않고 검색 결과·AI만 읽는 칸.
const metaFields = new Set([
  "seo.meta_title",
  "seo.meta_description",
  "seo.meta_keywords",
]);
export const metaOnly = (field: string) => metaFields.has(field);

// 바뀌는 항목 목록의 한 줄 설명. 무엇이 들어가는지 짧게 말한다.
export function changeBrief(change: {
  field: string;
  before: string;
  proposed: string;
}): string {
  const info = machineReadable(change.proposed);
  if (info) return `상품 정보 ${info.rows}줄 추가`;
  return change.before.trim() ? "내용을 고쳐요" : "빈칸을 채워요";
}
