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

  it("판매자 화면만으로 등록·자동 권한 확인·불러오기·AI 정비·자동 반영·보고서까지 이어진다", async () => {
    const backend = createVideoBackend({ instant: true });
    await loginAs(backend, "nurigyeol");
    expect(backend.hints.storeUrls()).toEqual([
      "https://smartstore.naver.com/nurigyeol",
    ]);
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
    expect(
      (await backend.gateway.manager(store.id, "invited")).managerStatus,
    ).toBe("invited");
    // 시험은 지연이 없어 다음 조회에서 운영자 확인이 끝난다(영상에서는 4초 뒤).
    expect(await backend.gateway.store(store.id)).toMatchObject({
      managerStatus: "verified",
      delegatedIdentity: { storeName: "누리결 스마트스토어" },
    });
    expect(backend.hints.products(store.id).map((item) => item.no)).toEqual([
      "9472810365",
      "9472810412",
      "9472810588",
      "9472810631",
    ]);

    // 상품을 불러오면 정비 전 자동 진단과 AI 조사가 함께 시작한다.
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
    expect(workspace.product.prepareJob?.status).toBe("succeeded");
    expect(workspace.product.baselineJob?.status).toBe("succeeded");
    const baseline = await backend.gateway.measureRuns(productId);
    expect(
      baseline.map((value) => [value.label, value.condition.provider]),
    ).toEqual([
      ["B0", "gemini"],
      ["B0", "openai"],
    ]);
    let plan = latestPlan(workspace)!;
    expect(plan.questions.map((question) => question.field)).toEqual([
      "care",
      "origin",
    ]);
    expect(backend.hints.answer(workspace.product.name, "origin")).toBe("중국");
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

    // 운영자 차례(반영 → 공개 확인 → 정비 후 측정)가 조회할 때마다 한 단계씩 자동으로 진행된다.
    const status = async () =>
      latestPlan(await backend.gateway.workspace(store.id, productId))!;
    expect((await status()).status).toBe("applying");
    expect((await status()).status).toBe("applied");
    expect((await status()).publication.checked_at).toBeTruthy();
    await status(); // 정비 후 측정 시작
    const runs = await backend.gateway.measureRuns(productId);
    const after = runs.filter((value) => value.planId === plan.id);
    expect(after.map((value) => [value.label, value.status])).toEqual([
      ["P1", "completed"],
      ["P1", "completed"],
    ]);
    expect(after[0].summary.totals.valid).toBe(25);
    const pairs = reportPairs(runs);
    expect(pairs).toHaveLength(2);
    expect(pairs[0].after.summary.totals.rates.identified!).toBeGreaterThan(
      pairs[0].before.summary.totals.rates.identified!,
    );
    const [summary] = (
      await backend.gateway.products(store.id, { page: 1, query: "" })
    ).items;
    expect(summary.summary?.measure.followUp).toBe(true);
    expect(summary.summary?.published).toBe(true);
  });

  it("처음 자료의 운영자 작업은 자동으로 진행하지 않는다", async () => {
    const backend = createVideoBackend({ instant: true });
    await loginAs(backend, "operator");
    const tasks = await backend.gateway.operatorTasks();
    const execute = tasks.find((task) => task.next === "execute")!;
    let workspace = await backend.gateway.workspace(
      execute.shopId,
      execute.productId,
    );
    for (let index = 0; index < 3; index += 1)
      workspace = await backend.gateway.workspace(
        execute.shopId,
        execute.productId,
      );
    expect(latestPlan(workspace)?.status).toBe("approved");
    workspace = await run(backend, workspace, {
      action: "apply",
      planId: execute.planId,
    });
    expect(latestPlan(workspace)?.status).toBe("applying");
    for (let index = 0; index < 3; index += 1)
      workspace = await backend.gateway.workspace(
        execute.shopId,
        execute.productId,
      );
    // 운영자가 직접 반영하면 공개 확인은 운영자가 기록한다.
    expect(latestPlan(workspace)).toMatchObject({
      status: "applied",
      publication: {},
    });
    const [store] = (
      await backend.gateway.operatorShops({
        page: 1,
        query: "",
        managerStatus: "invited",
      })
    ).shops;
    expect(store.name).toBe("포레담 티하우스");
    expect((await backend.gateway.store(store.id)).managerStatus).toBe(
      "invited",
    );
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
