import { z } from "zod";
import type { ApiClient } from "./client";

// 가입 전 무료 GEO 점검. 서버가 상품 페이지와 robots.txt를 코드로 읽어 점수를 매긴다.
export const geoCheckItemSchema = z.object({
  key: z.enum(["access", "text", "schema", "facts", "meta"]),
  title: z.string(),
  points: z.number().int(),
  max: z.number().int(),
  status: z.enum(["pass", "partial", "fail", "unknown"]),
  message: z.string(),
});
export const geoCheckSchema = z.object({
  url: z.string(),
  platform: z.enum(["smartstore", "cafe24", "other"]),
  score: z.number().int().nullable(),
  grade: z.string().nullable(),
  items: z.array(geoCheckItemSchema),
  unreadReason: z.string().nullable(),
  storeUrl: z.string(),
});
export type GeoCheck = z.infer<typeof geoCheckSchema>;
export type GeoCheckItem = z.infer<typeof geoCheckItemSchema>;
export type GeoCheckApi = { check: (url: string) => Promise<GeoCheck> };

export function createGeoCheckApi(client: ApiClient): GeoCheckApi {
  return {
    // 서버는 robots.txt(5초)와 페이지(10초)를 읽는다. 여유를 두고 기다린다.
    check: (url) =>
      client.request("/api/geo-check", geoCheckSchema, {
        method: "POST",
        body: { url },
        timeoutMs: 30_000,
      }),
  };
}

// 시연 모드: 외부 요청 없이 주소 모양에 따라 고정 결과를 돌려준다.
export function demoGeoCheckApi(): GeoCheckApi {
  return {
    check: async (raw) => {
      const url = raw.includes("://") ? raw.trim() : `https://${raw.trim()}`;
      let host = "";
      try {
        host = new URL(url).hostname;
      } catch {
        host = "";
      }
      if (!host.includes("."))
        throw new Error("상품 페이지 주소를 넣어 주세요.");
      if (host.endsWith("smartstore.naver.com")) {
        const store = new URL(url).pathname.split("/").filter(Boolean)[0];
        return {
          url,
          platform: "smartstore",
          score: null,
          grade: null,
          unreadReason:
            "네이버가 스마트스토어 전체에서 구글 외 수집기를 막고 있어 seelo도 본문을 읽지 않았어요. 가입하고 스토어를 연결하면 상품 정보를 확인해요.",
          storeUrl: `https://${host}${store ? `/${store}` : ""}`,
          items: [
            {
              key: "access",
              title: "AI 수집기 접근",
              points: 0,
              max: 25,
              status: "fail",
              message:
                "AI 수집기 6종을 모두 막고 있어요: ChatGPT 학습, ChatGPT 검색, ChatGPT 대화 중 열람, Gemini, Perplexity, Claude.",
            },
            ...(
              [
                ["text", "읽을 수 있는 글", 20],
                ["schema", "구조화 데이터", 20],
                ["facts", "핵심 상품 정보", 20],
                ["meta", "메타 정보", 15],
              ] as const
            ).map(([key, title, max]) => ({
              key,
              title,
              points: 0,
              max,
              status: "unknown" as const,
              message: "본문을 읽지 못해 확인하지 못했어요.",
            })),
          ],
        };
      }
      return {
        url,
        platform: host.endsWith("cafe24.com") ? "cafe24" : "other",
        score: 42,
        grade: "AI가 읽기 어려운 상태예요",
        unreadReason: null,
        storeUrl: `https://${host}`,
        items: [
          {
            key: "access",
            title: "AI 수집기 접근",
            points: 21,
            max: 25,
            status: "partial",
            message: "일부 AI 수집기를 막고 있어요: ChatGPT 학습.",
          },
          {
            key: "text",
            title: "읽을 수 있는 글",
            points: 0,
            max: 20,
            status: "fail",
            message:
              "이미지 14장에 비해 글이 120자뿐이에요. AI는 이미지 속 글을 잘 읽지 못해요.",
          },
          {
            key: "schema",
            title: "구조화 데이터",
            points: 0,
            max: 20,
            status: "fail",
            message:
              "상품 구조화 데이터(JSON-LD Product)가 없어요. AI가 상품명·가격을 정확히 집기 어려워요.",
          },
          {
            key: "facts",
            title: "핵심 상품 정보",
            points: 12,
            max: 20,
            status: "partial",
            message:
              "글로 적힌 정보: 소재·성분, 크기·용량, 원산지·제조. 빠진 정보: 사용·관리법, 인증·표시.",
          },
          {
            key: "meta",
            title: "메타 정보",
            points: 9,
            max: 15,
            status: "partial",
            message: "빠진 메타 정보: 공유 제목·설명, 공유 이미지.",
          },
        ],
      };
    },
  };
}
