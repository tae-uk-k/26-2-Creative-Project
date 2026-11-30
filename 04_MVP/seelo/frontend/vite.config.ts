import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// 같은 React 진입 파일을 쓰는 공개 화면에 URL별 검색 메타데이터를 제공한다.
function publicSearchPages(): Plugin {
  return {
    name: "seelo-public-search-pages",
    apply: "build",
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const index = bundle["index.html"];
        const defaultMetadata =
          '<title>seelo</title>\n    <meta name="robots" content="noindex" />';
        if (
          index?.type !== "asset" ||
          typeof index.source !== "string" ||
          !index.source.replaceAll("\r\n", "\n").includes(defaultMetadata)
        ) {
          this.error("공개 화면에 사용할 index.html을 찾을 수 없습니다.");
        }
        for (const [page, metadata] of Object.entries({
          landing: [
            "<title>seelo | 쇼핑몰 상품 정보 정비</title>",
            '<meta name="description" content="스마트스토어·카페24 상품 정보를 AI가 읽기 쉽게 정리합니다." />',
            '<link rel="canonical" href="https://seelo.site/" />',
            '<meta name="google-site-verification" content="kdIXjsi4O_R0jv8UvuRnFC_Xct1YmkqIiTupTO8LmGY" />',
          ],
          diagnosis: [
            "<title>쇼핑몰 상품 정보 무료 진단 · seelo</title>",
            '<meta name="description" content="스마트스토어·카페24 상품 주소를 입력하고 AI 검색에 필요한 상품 정보가 있는지 무료로 확인하세요." />',
            '<link rel="canonical" href="https://seelo.site/diagnosis" />',
          ],
        })) {
          this.emitFile({
            type: "asset",
            fileName: `${page}.html`,
            source: index.source
              .replaceAll("\r\n", "\n")
              .replace(defaultMetadata, metadata.join("\n    ")),
          });
        }
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), publicSearchPages()],
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
  test: { environment: "jsdom", restoreMocks: true, clearMocks: true },
});
