import { z } from "zod";
import { ApiError, type ApiClient } from "./client";

// 통합 관리(관리자 전용) 응답. 서버는 비밀번호 해시·토큰·세션 값을 보내지 않는다.
const iso = z.string().nullable();
const provider = z.enum(["email", "google", "kakao"]);
const role = z.enum(["owner", "admin"]);
const managerStatus = z.enum([
  "not_requested",
  "invited",
  "verified",
  "revoked",
]);
const jobKind = z.enum([
  "collect",
  "apply",
  "rollback",
  "verify",
  "catalog",
  "prepare",
  "forget_session",
  "measure",
]);
const jobStatus = z.enum(["queued", "running", "succeeded", "failed"]);

export const overviewSchema = z.object({
  users: z.object({
    total: z.number(),
    verified: z.number(),
    admins: z.number(),
    locked: z.number(),
    new7d: z.number(),
    active7d: z.number(),
  }),
  shops: z.object({
    total: z.number(),
    byManagerStatus: z.record(z.string(), z.number()),
  }),
  products: z.number(),
  plans: z.record(z.string(), z.number()),
  jobs: z.object({
    queued: z.number(),
    running: z.number(),
    failed24h: z.number(),
  }),
  settings: z.object({
    appEnv: z.string(),
    editMode: z.enum(["browser", "api"]),
    writesEnabled: z.boolean(),
    writeTargetShops: z.number(),
    browserRunner: z.enum(["worker", "inline"]),
    aiBackend: z.enum(["api", "local_cli"]),
    planModel: z.boolean(),
    measureModels: z.object({ openai: z.boolean(), gemini: z.boolean() }),
    webDiscovery: z.boolean(),
    autoPrepare: z.boolean(),
    autoMeasure: z.boolean(),
    configuredAdmins: z.number(),
  }),
});
export type Overview = z.infer<typeof overviewSchema>;

export const memberSchema = z.object({
  id: z.number(),
  email: z.string(),
  role,
  verified: z.boolean(),
  locked: z.boolean(),
  providers: z.array(provider),
  createdAt: z.string(),
  lastSeenAt: iso,
  shops: z.number(),
});
export type Member = z.infer<typeof memberSchema>;
export const memberPageSchema = z.object({
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  users: z.array(memberSchema),
});
export type MemberPage = z.infer<typeof memberPageSchema>;

export const auditEntrySchema = z.object({
  id: z.number(),
  action: z.string(),
  actorId: z.number().nullable(),
  actorEmail: z.string().nullable(),
  targetType: z.string(),
  targetId: z.number().nullable(),
  detail: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const memberDetailSchema = z.object({
  id: z.number(),
  email: z.string(),
  role,
  verifiedAt: iso,
  termsAgreedAt: iso,
  createdAt: z.string(),
  providers: z.array(provider),
  hasPassword: z.boolean(),
  failedLogins: z.number(),
  lockedUntil: iso,
  sessions: z.object({ active: z.number(), lastSeenAt: iso }),
  isSelf: z.boolean(),
  configuredAdmin: z.boolean(),
  shops: z.array(
    z.object({
      id: z.number(),
      platform: z.enum(["smartstore", "cafe24"]),
      name: z.string(),
      externalId: z.string(),
      managerStatus,
      products: z.number(),
    }),
  ),
  history: z.array(auditEntrySchema),
});
export type MemberDetail = z.infer<typeof memberDetailSchema>;

export const adminJobSchema = z.object({
  id: z.number(),
  kind: jobKind,
  status: jobStatus,
  errorCode: z.string().nullable(),
  shopId: z.number(),
  shopName: z.string(),
  platform: z.enum(["smartstore", "cafe24"]),
  ownerEmail: z.string(),
  productId: z.number().nullable(),
  planId: z.number().nullable(),
  createdAt: z.string(),
  startedAt: iso,
  finishedAt: iso,
});
export type AdminJob = z.infer<typeof adminJobSchema>;
export const adminJobPageSchema = z.object({
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  jobs: z.array(adminJobSchema),
});
export type AdminJobPage = z.infer<typeof adminJobPageSchema>;

export const auditPageSchema = z.object({
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  entries: z.array(auditEntrySchema),
});
export type AuditPage = z.infer<typeof auditPageSchema>;

export type MemberSearch = {
  page: number;
  query: string;
  role?: Member["role"];
  state?: "unverified" | "locked";
};
export type JobSearch = {
  page: number;
  status?: AdminJob["status"];
  kind?: AdminJob["kind"];
};
export type AuditSearch = { page: number; action?: string; actor: string };

function search(values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== "") params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function createAdminApi(client: ApiClient) {
  const memberCommand = (id: number, path: string, body?: unknown) =>
    client.request(`/api/admin/users/${id}/${path}`, memberDetailSchema, {
      method: "POST",
      body: body ?? {},
    });
  return {
    overview: (signal?: AbortSignal) =>
      client.request("/api/admin/overview", overviewSchema, { signal }),
    members: (value: MemberSearch, signal?: AbortSignal) =>
      client.request(
        `/api/admin/users${search({ ...value, pageSize: 20 })}`,
        memberPageSchema,
        { signal },
      ),
    member: (id: number, signal?: AbortSignal) =>
      client.request(`/api/admin/users/${id}`, memberDetailSchema, { signal }),
    setRole: (id: number, next: Member["role"]) =>
      memberCommand(id, "role", { role: next }),
    unlock: (id: number) => memberCommand(id, "unlock"),
    revokeSessions: (id: number) => memberCommand(id, "sessions/revoke"),
    jobs: (value: JobSearch, signal?: AbortSignal) =>
      client.request(
        `/api/admin/jobs${search({ ...value, pageSize: 20 })}`,
        adminJobPageSchema,
        { signal },
      ),
    audit: (value: AuditSearch, signal?: AbortSignal) =>
      client.request(
        `/api/admin/audit${search({ ...value, pageSize: 30 })}`,
        auditPageSchema,
        { signal },
      ),
  };
}
export type AdminApi = ReturnType<typeof createAdminApi>;

// 시연 모드: 메모리 자료로 화면 흐름만 보여 준다. 실제 계정을 바꾸지 않는다.
export function createDemoAdminApi(): AdminApi {
  const ago = (hours: number) =>
    new Date(Date.now() - hours * 3_600_000).toISOString();
  const members: MemberDetail[] = [
    {
      // 시연 운영자 계정(demoUsers.operator)과 같은 계정이다.
      id: 1,
      email: "operator@example.com",
      role: "admin",
      verifiedAt: ago(720),
      termsAgreedAt: ago(720),
      createdAt: ago(720),
      providers: ["email"],
      hasPassword: true,
      failedLogins: 0,
      lockedUntil: null,
      sessions: { active: 1, lastSeenAt: ago(0.1) },
      isSelf: true,
      configuredAdmin: true,
      shops: [],
      history: [],
    },
    {
      id: 2,
      email: "honey-shop@seelo.example",
      role: "owner",
      verifiedAt: ago(200),
      termsAgreedAt: ago(200),
      createdAt: ago(200),
      providers: ["email"],
      hasPassword: true,
      failedLogins: 0,
      lockedUntil: null,
      sessions: { active: 2, lastSeenAt: ago(3) },
      isSelf: false,
      configuredAdmin: false,
      shops: [
        {
          id: 11,
          platform: "smartstore",
          name: "꿀단지 마켓",
          externalId: "honeymarket",
          managerStatus: "verified",
          products: 3,
        },
      ],
      history: [],
    },
    {
      id: 3,
      email: "grain-mall@seelo.example",
      role: "owner",
      verifiedAt: ago(90),
      termsAgreedAt: ago(90),
      createdAt: ago(90),
      providers: ["kakao"],
      hasPassword: false,
      failedLogins: 0,
      lockedUntil: null,
      sessions: { active: 0, lastSeenAt: ago(50) },
      isSelf: false,
      configuredAdmin: false,
      shops: [
        {
          id: 12,
          platform: "cafe24",
          name: "곡물창고",
          externalId: "grainstore",
          managerStatus: "invited",
          products: 0,
        },
      ],
      history: [],
    },
    {
      id: 4,
      email: "locked-user@seelo.example",
      role: "owner",
      verifiedAt: ago(30),
      termsAgreedAt: ago(30),
      createdAt: ago(30),
      providers: ["email"],
      hasPassword: true,
      failedLogins: 5,
      lockedUntil: ago(-0.5),
      sessions: { active: 0, lastSeenAt: null },
      isSelf: false,
      configuredAdmin: false,
      shops: [],
      history: [],
    },
    {
      id: 5,
      email: "new-signup@seelo.example",
      role: "owner",
      verifiedAt: null,
      termsAgreedAt: ago(1),
      createdAt: ago(1),
      providers: ["email"],
      hasPassword: true,
      failedLogins: 0,
      lockedUntil: null,
      sessions: { active: 0, lastSeenAt: null },
      isSelf: false,
      configuredAdmin: false,
      shops: [],
      history: [],
    },
  ];
  const jobs: AdminJob[] = [
    {
      id: 31,
      kind: "collect",
      status: "failed",
      errorCode: "login_required",
      shopId: 12,
      shopName: "곡물창고",
      platform: "cafe24",
      ownerEmail: "grain-mall@seelo.example",
      productId: null,
      planId: null,
      createdAt: ago(5),
      startedAt: ago(5),
      finishedAt: ago(4.9),
    },
    {
      id: 30,
      kind: "apply",
      status: "succeeded",
      errorCode: null,
      shopId: 11,
      shopName: "꿀단지 마켓",
      platform: "smartstore",
      ownerEmail: "honey-shop@seelo.example",
      productId: 21,
      planId: 41,
      createdAt: ago(20),
      startedAt: ago(20),
      finishedAt: ago(19.9),
    },
    {
      id: 29,
      kind: "prepare",
      status: "running",
      errorCode: null,
      shopId: 11,
      shopName: "꿀단지 마켓",
      platform: "smartstore",
      ownerEmail: "honey-shop@seelo.example",
      productId: 22,
      planId: null,
      createdAt: ago(0.2),
      startedAt: ago(0.1),
      finishedAt: null,
    },
  ];
  let nextAudit = 100;
  const entries: AuditEntry[] = [
    {
      id: 3,
      action: "commerce.approve",
      actorId: 2,
      actorEmail: "honey-shop@seelo.example",
      targetType: "commerce_plan",
      targetId: 41,
      detail: {},
      createdAt: ago(21),
    },
    {
      id: 2,
      action: "commerce.manager",
      actorId: 1,
      actorEmail: "operator@example.com",
      targetType: "commerce_shop",
      targetId: 11,
      detail: { status: "verified" },
      createdAt: ago(150),
    },
    {
      id: 1,
      action: "commerce.register",
      actorId: 2,
      actorEmail: "honey-shop@seelo.example",
      targetType: "commerce_shop",
      targetId: 11,
      detail: {},
      createdAt: ago(199),
    },
  ];
  const find = (id: number) => {
    const member = members.find((item) => item.id === id);
    if (!member) throw new ApiError(404, "NOT_FOUND", "찾을 수 없어요");
    return member;
  };
  const conflict = (reason: string) =>
    new ApiError(409, "INVALID_STATE", "지금은 할 수 없는 요청이에요", {
      reason,
    });
  const log = (member: MemberDetail, action: string, detail = {}) => {
    const entry: AuditEntry = {
      id: nextAudit++,
      action,
      actorId: 1,
      actorEmail: "operator@example.com",
      targetType: "user",
      targetId: member.id,
      detail,
      createdAt: new Date().toISOString(),
    };
    entries.unshift(entry);
    member.history.unshift(entry);
  };
  const target = (id: number) => {
    const member = find(id);
    if (member.isSelf) throw conflict("self");
    return member;
  };
  const summary = (member: MemberDetail): Member => ({
    id: member.id,
    email: member.email,
    role: member.role,
    verified: member.verifiedAt !== null,
    locked: member.lockedUntil !== null,
    providers: member.providers,
    createdAt: member.createdAt,
    lastSeenAt: member.sessions.lastSeenAt,
    shops: member.shops.length,
  });
  const page = <T>(items: T[], value: number, size: number) => ({
    total: items.length,
    page: value,
    pageSize: size,
    slice: items.slice((value - 1) * size, value * size),
  });
  return {
    overview: async () => ({
      users: {
        total: members.length,
        verified: members.filter((m) => m.verifiedAt).length,
        admins: members.filter((m) => m.role === "admin").length,
        locked: members.filter((m) => m.lockedUntil).length,
        new7d: 2,
        active7d: 3,
      },
      shops: { total: 2, byManagerStatus: { verified: 1, invited: 1 } },
      products: 3,
      plans: { draft: 1, applied: 2 },
      jobs: {
        queued: 0,
        running: jobs.filter((j) => j.status === "running").length,
        failed24h: jobs.filter((j) => j.status === "failed").length,
      },
      settings: {
        appEnv: "dev",
        editMode: "browser",
        writesEnabled: false,
        writeTargetShops: 0,
        browserRunner: "worker",
        aiBackend: "api",
        planModel: true,
        measureModels: { openai: true, gemini: false },
        webDiscovery: false,
        autoPrepare: true,
        autoMeasure: true,
        configuredAdmins: 1,
      },
    }),
    members: async (value) => {
      const text = value.query.trim().toLowerCase();
      const found = members
        .filter((m) => !text || m.email.includes(text))
        .filter((m) => !value.role || m.role === value.role)
        .filter(
          (m) =>
            !value.state ||
            (value.state === "locked" ? m.lockedUntil : !m.verifiedAt),
        );
      const result = page(found, value.page, 20);
      return { ...result, users: result.slice.map(summary) };
    },
    member: async (id) => structuredClone(find(id)),
    setRole: async (id, next) => {
      const member = target(id);
      if (member.role !== next) {
        if (next === "admin" && !member.verifiedAt)
          throw conflict("unverified");
        if (next === "owner" && member.configuredAdmin)
          throw conflict("configured_admin");
        log(member, "admin.user_role", { from: member.role, to: next });
        member.role = next;
      }
      return structuredClone(member);
    },
    unlock: async (id) => {
      const member = target(id);
      member.failedLogins = 0;
      member.lockedUntil = null;
      log(member, "admin.user_unlock");
      return structuredClone(member);
    },
    revokeSessions: async (id) => {
      const member = target(id);
      log(member, "admin.user_sessions", { revoked: member.sessions.active });
      member.sessions = { ...member.sessions, active: 0 };
      return structuredClone(member);
    },
    jobs: async (value) => {
      const found = jobs
        .filter((j) => !value.status || j.status === value.status)
        .filter((j) => !value.kind || j.kind === value.kind);
      const result = page(found, value.page, 20);
      return { ...result, jobs: result.slice };
    },
    audit: async (value) => {
      const actor = value.actor.trim().toLowerCase();
      const found = entries
        .filter(
          (e) =>
            !value.action ||
            e.action === value.action ||
            e.action.startsWith(`${value.action}.`),
        )
        .filter((e) => !actor || (e.actorEmail ?? "").includes(actor));
      const result = page(found, value.page, 30);
      return { ...result, entries: result.slice };
    },
  };
}
