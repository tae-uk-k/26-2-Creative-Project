import { afterEach, describe, expect, it } from "vitest";
import { ApiError } from "../src/api/client";
import { reportPairs } from "../src/commerce/report";
import {
  latestPlan,
  validChanges,
  validateCommand,
} from "../src/commerce/rules";
import type { Workspace } from "../src/commerce/schemas";
import {
  createVideoBackend,
  resetVideoDemo,
} from "../src/commerce/video-gateway";
import { contents, videoAccounts } from "../src/commerce/video-data";

afterEach(() => {
  resetVideoDemo();
  localStorage.clear();
  sessionStorage.clear();
});
const account = (key: string) =>
  videoAccounts.find((value) => value.key === key)!;
async function loginAs(
  backend: ReturnType<typeof createVideoBackend>,
  key: string,
) {
  const { email, password } = account(key);
  return (await backend.auth.login({ email, password })).user;
}
// 화면과 같은 검사(validateCommand)를 거친 뒤 명령을 보낸다.
async function run(
  backend: ReturnType<typeof createVideoBackend>,
  workspace: Workspace,
  command: Parameters<typeof validateCommand>[1],
) {
  const user = await backend.auth.me();
  validateCommand(workspace, command, {
    isAdmin: user.role === "admin",
    userId: user.id,
  });
  return backend.gateway.command(
    workspace.store.id,
    workspace.product.id,
    command,
  );
}

describe("영상 시연 자료", () => {
  it("공개 자료 인용문에 확인한 값이 그대로 들어 있다", () => {
    for (const content of Object.values(contents))
      for (const fact of content.research) {
        expect(fact.quote).toContain(fact.value);
        expect(fact.source.startsWith("https://")).toBe(true);
      }
  });

  it("로그인 정보가 맞을 때만 들어가고 탭 세션으로 사용자를 구분한다", async () => {
    const backend = createVideoBackend({ instant: true });
    await expect(backend.auth.me()).rejects.toMatchObject({ status: 401 });
    await expect(
      backend.auth.login({ email: account("nurigyeol").email, password: "x" }),
    ).rejects.toBeInstanceOf(ApiError);
    const seller = await loginAs(backend, "nurigyeol");
    expect(seller.role).toBe("owner");
    const stores = await backend.gateway.stores();
    expect(stores.map((store) => store.name)).toEqual(["누리결 공식몰"]);
    await backend.auth.logout();
    const operator = await loginAs(backend, "operator");
    expect(operator.role).toBe("admin");
    expect(await backend.gateway.stores()).toEqual([]);
    const tasks = await backend.gateway.operatorTasks();
    expect(tasks.map((task) => task.next).sort()).toEqual([
      "customer_approval",
      "execute",
      "manual_edit",
    ]);
  });

  it("처음 자료의 보고서·질문·승인 상태가 화면 규칙과 맞다", async () => {
    const backend = createVideoBackend({ instant: true });
    await loginAs(backend, "nurigyeol");
    const [store] = await backend.gateway.stores();
    const page = await backend.gateway.products(store.id, {
      page: 1,
      query: "",
    });
    expect(page.items.map((item) => item.name)).toEqual([
      "누리결 스테인리스 진공 텀블러 500mL",
      "누리결 세라믹 코팅 머그 350mL",
      "누리결 원터치 보온병 750mL",
    ]);
    const bottle = page.items.find((item) => item.externalId === "31")!;
    expect(bottle.summary?.measure.followUp).toBe(true);
    expect(
      reportPairs(await backend.gateway.measureRuns(bottle.id)),
    ).toHaveLength(2);
    const mug = page.items.find((item) => item.externalId === "18")!;
    const workspace = await backend.gateway.workspace(store.id, mug.id);
    const plan = latestPlan(workspace)!;
    expect(plan.questions.map((question) => question.field)).toEqual([
      "material",
      "care",
    ]);
    expect(validChanges(workspace, plan)).toBe(true);
  });

  it("스토어 등록부터 위임 확인·불러오기·AI 정비·반영·측정까지 이어진다", async () => {
    const backend = createVideoBackend({ instant: true });
    await loginAs(backend, "nurigyeol");
    const store = await backend.gateway.addStore({
      storeUrl: "https://smartstore.naver.com/nurigyeol",
    });
    expect(store).toMatchObject({
      platform: "smartstore",
      externalId: "nurigyeol",
      name: "누리결 스마트스토어",
      editingMode: "browser",
      managerStatus: "not_requested",
    });
    await expect(
      backend.gateway.addStore({ storeUrl: "smartstore.naver.com/nurigyeol" }),
    ).rejects.toMatchObject({ status: 409 });
    await backend.gateway.manager(store.id, "invited");
    await expect(
      backend.gateway.importProduct(store.id, { externalId: "9472810365" }),
    ).rejects.toMatchObject({ status: 409 });

    // 운영자가 위임을 확인한다.
    await backend.auth.logout();
    await loginAs(backend, "operator");
    await expect(
      backend.gateway.operatorShops({
        page: 1,
        query: "",
        managerStatus: "invited",
      }),
    ).resolves.toMatchObject({ total: 2 });
    await backend.gateway.manager(store.id, "verified", {
      storeName: "누리결 스마트스토어",
    });

    // 사장님이 상품을 불러오고 AI 정비안을 승인한다.
    await backend.auth.logout();
    await loginAs(backend, "nurigyeol");
    const unknown = await backend.gateway.importProduct(store.id, {
      externalId: "123",
    });
    if (unknown.kind !== "job") throw new Error("작업이어야 합니다.");
    expect((await backend.gateway.job(unknown.job.id)).errorCode).toBe(
      "browser_read_failed",
    );
    const started = await backend.gateway.importProduct(store.id, {
      productUrl: "https://smartstore.naver.com/nurigyeol/products/10284731562",
    });
    if (started.kind !== "job") throw new Error("작업이어야 합니다.");
    expect(started.job.status).toBe("running");
    const job = await backend.gateway.job(started.job.id);
    expect(job.status).toBe("succeeded");
    const productId = Number(job.result.productId);
    let workspace = await backend.gateway.workspace(store.id, productId);
    expect(workspace.product.externalId).toBe("9472810365");
    workspace = await run(backend, workspace, {
      action: "prepare",
      sourceUrls: [],
    });
    expect(workspace.product.prepareJob?.status).toBe("running");
    workspace = await backend.gateway.workspace(store.id, productId);
    let plan = latestPlan(workspace)!;
    expect(plan.questions.map((question) => question.field)).toEqual([
      "care",
      "origin",
    ]);
    workspace = await run(backend, workspace, {
      action: "answers",
      answers: contents.tumbler.answers,
    });
    await run(backend, workspace, { action: "prepare", sourceUrls: [] });
    workspace = await backend.gateway.workspace(store.id, productId);
    plan = latestPlan(workspace)!;
    expect(plan.status).toBe("draft");
    expect(plan.questions).toEqual([]);
    expect(plan.changes.map((change) => [change.field, change.method])).toEqual(
      [["description", "browser"]],
    );
    expect(plan.changes[0].proposed).toContain('data-seelo="product-facts"');
    expect(plan.changes[0].proposed).toContain("Q. 원산지는 어떻게 되나요?");
    workspace = await run(backend, workspace, {
      action: "approve",
      planId: plan.id,
      snapshotHash: workspace.product.snapshotHash,
      fields: ["description"],
    });
    expect(latestPlan(workspace)?.status).toBe("approved");

    // 운영자가 반영하고 공개 페이지를 확인한 뒤 정비 후 측정을 한다.
    await backend.auth.logout();
    await loginAs(backend, "operator");
    workspace = await backend.gateway.workspace(store.id, productId);
    workspace = await run(backend, workspace, {
      action: "apply",
      planId: plan.id,
    });
    expect(latestPlan(workspace)?.status).toBe("applying");
    workspace = await backend.gateway.workspace(store.id, productId);
    expect(latestPlan(workspace)?.status).toBe("applied");
    expect(workspace.writes).toHaveLength(1);
    workspace = await run(backend, workspace, {
      action: "publication",
      planId: plan.id,
      pcUrl: "https://smartstore.naver.com/nurigyeol/products/10284731562",
      mobileUrl:
        "https://m.smartstore.naver.com/nurigyeol/products/10284731562",
      pcMatches: true,
      mobileMatches: true,
      note: "확인",
    });
    expect(latestPlan(workspace)?.publication.checked_at).toBeTruthy();
    const set = await backend.gateway.createMeasureSet(productId, {
      name: "기본 질문",
      queries: contents.tumbler.measure,
    });
    const measured = await backend.gateway.runMeasure(set.id, {
      label: "P1",
      provider: "openai",
      repeats: 3,
    });
    expect(measured).toMatchObject({ status: "running", planId: plan.id });
    const [finished] = await backend.gateway.measureRuns(productId);
    expect(finished.status).toBe("completed");
    expect(finished.summary.totals.valid).toBe(15);
    expect(finished.summary.totals.rates.identified).toBeGreaterThan(0.3);
  });

  it("가입 인증과 탈퇴가 시연 자료 안에서 끝난다", async () => {
    const backend = createVideoBackend({ instant: true });
    await expect(
      backend.auth.signup({
        email: account("nurigyeol").email,
        password: "abcd1234",
        passwordConfirm: "abcd1234",
        agreeTerms: true,
        agreePrivacy: true,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await backend.auth.signup({
      email: "hello@sodamstudio.kr",
      password: "sodam2026!",
      passwordConfirm: "sodam2026!",
      agreeTerms: true,
      agreePrivacy: true,
    });
    const { user } = await backend.auth.verify("welcome");
    expect(user.email).toBe("hello@sodamstudio.kr");
    expect(await backend.gateway.stores()).toEqual([]);
    await backend.account.remove("탈퇴합니다");
    await expect(backend.auth.me()).rejects.toMatchObject({ status: 401 });
    await expect(
      backend.auth.login({
        email: "hello@sodamstudio.kr",
        password: "sodam2026!",
      }),
    ).rejects.toBeInstanceOf(ApiError);
  });
});
