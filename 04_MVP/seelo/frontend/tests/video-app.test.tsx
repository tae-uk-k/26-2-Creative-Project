import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "../src/app/router";
import { createRuntime, RuntimeProvider } from "../src/app/runtime";
import {
  createVideoBackend,
  resetVideoDemo,
} from "../src/commerce/video-gateway";

afterEach(() => {
  cleanup();
  resetVideoDemo();
  localStorage.clear();
  sessionStorage.clear();
});
const slow = { timeout: 4000 };

describe("영상 시연 화면", () => {
  it("로그인 화면에서 시연 계정으로 들어가고 시연 띠를 보이지 않는다", async () => {
    render(
      <RuntimeProvider runtime={createRuntime("video", createVideoBackend())}>
        <MemoryRouter initialEntries={["/home"]}>
          <AppRoutes />
        </MemoryRouter>
      </RuntimeProvider>,
    );
    fireEvent.change(await screen.findByLabelText("이메일", {}, slow), {
      target: { value: "owner@nurigyeol.kr" },
    });
    fireEvent.change(screen.getByLabelText("비밀번호"), {
      target: { value: "nuri2026!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));
    expect(
      await screen.findByRole("heading", { name: "오늘 할 일" }, slow),
    ).toBeTruthy();
    expect(
      await screen.findByText("스토어를 연결하고 시작하세요", {}, slow),
    ).toBeTruthy();
    expect(screen.queryByRole("note")).toBeNull();
    expect(
      screen.getByRole("link", { name: /owner@nurigyeol.kr/ }),
    ).toBeTruthy();
  }, 10_000);

  it("무료 진단은 점검 과정을 보여 주다가 화면을 누르면 결과로 넘어간다", async () => {
    render(
      <RuntimeProvider runtime={createRuntime("video", createVideoBackend())}>
        <MemoryRouter initialEntries={["/diagnosis"]}>
          <AppRoutes />
        </MemoryRouter>
      </RuntimeProvider>,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "무료 진단하기" }, slow),
    );
    const progress = await screen.findByRole(
      "region",
      { name: "진단 진행" },
      slow,
    );
    expect(progress.textContent).toContain(
      "https://nurigyeol.cafe24.com/product/detail.html?product_no=24",
    );
    // 결과가 와도 누르기 전에는 진행 화면을 유지한다.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("region", { name: "진단 점수" })).toBeNull();
    fireEvent.click(progress);
    expect(
      await screen.findByRole("region", { name: "진단 점수" }, slow),
    ).toBeTruthy();
  }, 10_000);

  it("이미 연결한 스토어를 진단하고 들어오면 오류 대신 그 스토어로 간다", async () => {
    const backend = createVideoBackend();
    await backend.auth.login({
      email: "hello@dalbitpantry.kr",
      password: "dalbit2026!",
    });
    render(
      <RuntimeProvider runtime={createRuntime("video", backend)}>
        <MemoryRouter
          initialEntries={[
            `/stores/new?from=diagnosis&storeUrl=${encodeURIComponent("https://dalbitpantry.cafe24.com")}`,
          ]}
        >
          <AppRoutes />
        </MemoryRouter>
      </RuntimeProvider>,
    );
    expect(
      await screen.findByRole("heading", { name: "달빛팬트리" }, slow),
    ).toBeTruthy();
    expect(screen.queryByText("이미 등록한 스토어입니다.")).toBeNull();
  }, 10_000);

  it("로그인 칸은 미리 채워지고 계정을 고르면 비밀번호가 따라온다", async () => {
    render(
      <RuntimeProvider runtime={createRuntime("video", createVideoBackend())}>
        <MemoryRouter initialEntries={["/login"]}>
          <AppRoutes />
        </MemoryRouter>
      </RuntimeProvider>,
    );
    const email = (await screen.findByLabelText(
      "이메일",
      {},
      slow,
    )) as HTMLInputElement;
    const password = screen.getByLabelText("비밀번호") as HTMLInputElement;
    expect([email.value, password.value]).toEqual([
      "owner@nurigyeol.kr",
      "nuri2026!",
    ]);
    fireEvent.change(email, { target: { value: "ops@seelo.kr" } });
    expect(password.value).toBe("seelo2026!");
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));
    expect(
      await screen.findByRole("heading", { name: "운영 관리" }, slow),
    ).toBeTruthy();
  }, 10_000);
});
