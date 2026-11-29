import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { ApiClient } from "../src/api/client";
import { createAdminApi } from "../src/api/admin";
import { AppRoutes } from "../src/app/router";
import {
  createRuntime,
  demoUsers,
  RuntimeProvider,
  sessionKey,
  type Runtime,
} from "../src/app/runtime";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});
function mount(path: string, persona: "operator" | "seller" = "operator") {
  const runtime: Runtime = createRuntime("demo");
  runtime.queryClient.setQueryData(sessionKey, demoUsers[persona]);
  render(
    <RuntimeProvider runtime={runtime}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </RuntimeProvider>,
  );
  return runtime;
}
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("통합 관리", () => {
  it("운영 관리 메뉴에서 현황·회원·작업 기록·감사 기록으로 오간다", async () => {
    mount("/operator/overview");
    // 화면마다 머리글이 새로 그려지므로 메뉴를 매번 다시 찾는다.
    const menu = async (name: string) =>
      within(
        await screen.findByRole("navigation", { name: "운영 관리 메뉴" }),
      ).getByRole("link", { name });
    expect((await menu("작업함")).getAttribute("href")).toBe("/operator");
    expect(await screen.findByText("전체 회원")).toBeDefined();
    // 0보다 큰 숫자만 해당 목록으로 이어진다. 실패한 작업은 작업 기록의 실패 목록으로 간다.
    expect(
      screen
        .getByRole("link", { name: /최근 24시간 실패/ })
        .getAttribute("href"),
    ).toBe("/operator/jobs?status=failed");
    expect(screen.getByText("서버 설정")).toBeDefined();
    expect(screen.queryByText(/sk-|API_KEY/)).toBeNull();
    fireEvent.click(await menu("회원"));
    expect(
      await screen.findByRole("list", { name: "회원 목록" }),
    ).toBeDefined();
    fireEvent.click(await menu("작업 기록"));
    expect(await screen.findByText(/상품 불러오기 · 곡물창고/)).toBeDefined();
    fireEvent.click(await menu("감사 기록"));
    expect(await screen.findByText("정비안 승인")).toBeDefined();
  });

  it("회원을 검색하고 상세에서 관리자 지정·잠금 해제·로그아웃을 확인 뒤 실행한다", async () => {
    mount("/operator/members?state=locked");
    const list = await screen.findByRole("list", { name: "회원 목록" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(within(list).getByText("locked-user@seelo.example"));
    expect(await screen.findByText(/까지 · 연속 실패 5회/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "로그인 잠금 풀기" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "잠금 풀기",
      }),
    );
    expect(await screen.findByText("반영했습니다.")).toBeDefined();
    expect(
      screen.queryByRole("button", { name: "로그인 잠금 풀기" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "관리자로 지정" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/관리자로 지정할까요/)).toBeDefined();
    fireEvent.click(dialog.getByRole("button", { name: "관리자로 지정" }));
    expect(
      await screen.findByRole("button", { name: "관리자 권한 거두기" }),
    ).toBeDefined();
    expect(screen.getAllByText("역할 변경").length).toBeGreaterThan(0);
  });

  it("내 계정과 인증 전 계정에는 쓸 수 없는 행동 버튼을 숨긴다", async () => {
    mount("/operator/members/1");
    expect(await screen.findByText(/내 계정입니다/)).toBeDefined();
    expect(screen.queryByRole("button", { name: /관리자/ })).toBeNull();
    cleanup();
    mount("/operator/members/5");
    expect(
      await screen.findByText("new-signup@seelo.example", { selector: "h1" }),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: "관리자로 지정" })).toBeNull();
  });

  it("판매자 계정에는 통합 관리를 보여 주지 않는다", async () => {
    mount("/operator/members", "seller");
    expect(
      await screen.findByText("관리자 계정만 볼 수 있습니다."),
    ).toBeDefined();
    expect(screen.queryByRole("list", { name: "회원 목록" })).toBeNull();
  });

  it("실제 서버 응답을 검사하고 역할 변경 요청을 보낸다", async () => {
    const detail = {
      id: 7,
      email: "member@seelo.test",
      role: "admin",
      verifiedAt: "2026-11-01T00:00:00Z",
      termsAgreedAt: "2026-11-01T00:00:00Z",
      createdAt: "2026-11-01T00:00:00Z",
      providers: ["google"],
      hasPassword: false,
      failedLogins: 0,
      lockedUntil: null,
      sessions: { active: 1, lastSeenAt: "2026-11-02T00:00:00Z" },
      isSelf: false,
      configuredAdmin: false,
      shops: [],
      history: [],
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (path, init) => {
        if (path === "/api/auth/csrf")
          return new Response(null, { status: 204 });
        if (String(path).startsWith("/api/admin/users?"))
          return json({ total: 0, page: 1, pageSize: 20, users: [] });
        expect(path).toBe("/api/admin/users/7/role");
        expect(JSON.parse(String(init?.body))).toEqual({ role: "admin" });
        return json(detail);
      });
    const admin = createAdminApi(
      new ApiClient({ fetch: fetcher, cookie: () => "seelo_csrf=t" }),
    );
    await admin.members({ page: 2, query: "a b", role: "owner" });
    expect(fetcher.mock.calls[0][0]).toBe(
      "/api/admin/users?page=2&query=a+b&role=owner&pageSize=20",
    );
    expect((await admin.setRole(7, "admin")).role).toBe("admin");
    // 응답 모양이 다르면 화면에 넣지 않는다.
    fetcher.mockImplementationOnce(async () =>
      json({ ...detail, role: "root" }),
    );
    await expect(admin.member(7)).rejects.toThrow();
  });
});
