import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "../src/app/router";
import {
  createRuntime,
  demoUsers,
  RuntimeProvider,
  sessionKey,
  tourRequested,
  type Runtime,
} from "../src/app/runtime";

// 둘러보기는 페이지를 새로 불러와 시연 자료로 다시 시작한다. 이동 함수만 바꿔 기록한다.
const original = window.location;
let assign: ReturnType<typeof vi.fn>;
beforeEach(() => {
  assign = vi.fn();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...original, assign },
  });
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: original,
  });
});
function mount(path: string, runtime: Runtime) {
  render(
    <RuntimeProvider runtime={runtime}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </RuntimeProvider>,
  );
}

describe("둘러보기", () => {
  it("주소나 세션 저장소에 둘러보기 표시가 있을 때만 시연 자료로 연다", () => {
    expect(tourRequested("")).toBe(false);
    expect(tourRequested("?tour=1")).toBe(true);
    // 새로고침해서 주소의 표시가 없어져도 이어진다.
    expect(tourRequested("")).toBe(true);
    sessionStorage.clear();
    expect(tourRequested("?tour=0")).toBe(false);
    // 실제 서버 모드에는 둘러보기가 붙지 않는다.
    expect(createRuntime("api", null, { tour: true }).tour).toBe(false);
    expect(createRuntime("demo", null, { tour: true }).tour).toBe(true);
  });

  it("로그인하지 않은 방문자는 랜딩 머리글의 둘러보기로 들어간다", async () => {
    const runtime = createRuntime("api");
    runtime.queryClient.setQueryData(sessionKey, null);
    mount("/", runtime);
    fireEvent.click(await screen.findByRole("button", { name: "둘러보기" }));
    expect(assign).toHaveBeenCalledWith("/home?tour=1");
    expect(screen.getByRole("link", { name: "로그인" })).toBeDefined();
  });

  it("둘러보는 중에는 시연 띠에서 화면을 바꾸고 끝낼 수 있다", async () => {
    const runtime = createRuntime("demo", null, { tour: true });
    runtime.queryClient.setQueryData(sessionKey, demoUsers.seller);
    mount("/home", runtime);
    expect(await screen.findByText("둘러보기 중")).toBeDefined();
    expect(screen.getByRole("button", { name: "사장님 화면" })).toBeDefined();
    expect(screen.queryByRole("link", { name: "소개 화면" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "처음부터" }));
    expect(assign).toHaveBeenLastCalledWith("/home?tour=1");
    sessionStorage.setItem("seelo-tour", "1");
    fireEvent.click(screen.getByRole("button", { name: "끝내기" }));
    expect(assign).toHaveBeenLastCalledWith("/");
    expect(sessionStorage.getItem("seelo-tour")).toBeNull();
  });

  it("둘러보는 중 랜딩에서는 계속 둘러보거나 끝내고 로그인한다", async () => {
    const runtime = createRuntime("demo", null, { tour: true });
    runtime.queryClient.setQueryData(sessionKey, demoUsers.seller);
    mount("/", runtime);
    expect(
      (await screen.findByRole("link", { name: "계속 둘러보기" })).getAttribute(
        "href",
      ),
    ).toBe("/home");
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));
    expect(assign).toHaveBeenCalledWith("/login");
  });

  it("발표용 시연 빌드에는 둘러보기 버튼이 없다", async () => {
    const runtime = createRuntime("demo");
    runtime.queryClient.setQueryData(sessionKey, demoUsers.seller);
    mount("/home", runtime);
    expect(await screen.findByText("시연")).toBeDefined();
    expect(screen.getByRole("link", { name: "소개 화면" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "끝내기" })).toBeNull();
  });
});

describe("둘러보기 정비안", () => {
  it("상세설명에 서버와 같은 상품 정보 영역을 붙여 'AI가 읽는 정보'가 보인다", async () => {
    const { demoFactsSection, withFactsSection } =
      await import("../src/commerce/demo-gateway");
    const { machineReadable } = await import("../src/commerce/machine");
    const facts = [
      {
        key: "material" as const,
        value: "스테인리스 <304>",
        identity: "T",
        source_url: "https://www.example.com/a",
        quote: "스테인리스 <304>",
      },
      {
        key: "size" as const,
        value: "지름 7cm",
        identity: "T",
        source_url: null,
        quote: "지름 7cm",
        source: "owner_answer" as const,
      },
    ];
    const section = demoFactsSection("시연 텀블러", facts);
    const once = withFactsSection("<p>본문</p>", section);
    // 다시 만들어도 영역이 하나만 남는다.
    const twice = withFactsSection(once, section);
    expect(twice.match(/data-seelo/g)).toHaveLength(1);
    expect(twice).toContain("&lt;304&gt;");
    expect(machineReadable(twice)).toMatchObject({
      table: true,
      rows: 2,
      sources: 2,
      faq: 1,
      folded: 1,
    });
  });
});
