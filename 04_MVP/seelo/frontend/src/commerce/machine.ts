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

// 구조화 데이터가 없을 때 이유. 서버 규칙(facts_section)과 같은 조건이다.
// 판매자에게는 설정 이름을 보이지 않는다. 운영자에게만 바꿀 설정을 알려 준다.
export function jsonLdAbsentReason(
  platform: Platform,
  operator = false,
): string {
  if (platform === "smartstore")
    return "스마트스토어가 스크립트를 지워 넣지 않습니다";
  return operator
    ? "서버 설정(COMMERCE_JSON_LD)이 꺼져 있습니다"
    : "이 쇼핑몰에는 아직 넣지 않습니다";
}
