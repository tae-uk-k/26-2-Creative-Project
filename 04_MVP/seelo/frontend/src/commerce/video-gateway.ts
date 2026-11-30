// 영상 촬영용 시연(video 모드). 실제 서버 없이 로그인·스토어 연결·상품 불러오기·AI 정비·반영·측정을
// 화면에서 끝까지 진행한다. 외부 요청·상품 수정·AI 호출은 없다.
// - 자료는 브라우저 저장소(localStorage)에 남아 새로고침·다른 탭에서도 이어진다. `/demo/reset`으로 지운다.
// - 로그인은 탭마다 따로다(sessionStorage). 한 창은 사장님, 다른 창은 운영자로 열 수 있다.
// - 수집·AI 준비·반영·측정은 실제처럼 몇 초 동안 진행 중으로 보인 뒤 끝난다.
// - 운영자 차례(권한 확인·반영·공개 확인·정비 후 측정)는 잠시 뒤 자동으로 진행한다. 사장님 화면만으로 끝까지 찍는다.
//   운영자 창에서 먼저 처리하면 자동 진행은 건너뛴다. 처음 자료(달빛팬트리·포레담)는 운영자 화면 시연용으로 그대로 둔다.
import { ApiError } from "../api/client";
import {
  loginSchema,
  resetSchema,
  signupSchema,
  type createAuthApi,
  type User,
} from "../api/auth";
import {
  deleteConfirmText,
  passwordChangeSchema,
  type AccountApi,
} from "../api/account";
import { approvedChanges, latestPlan, validateCommand } from "./rules";
import {
  allowedFields,
  factNames,
  manualSnapshotSchema,
  storeInputSchema,
  type Catalog,
  type CommerceGateway,
  type Command,
  type EditingMode,
  type Fact,
  type FactKey,
  type Field,
  type FieldSupport,
  type Job,
  type MeasureRun,
  type MeasureSet,
  type Plan,
  type Platform,
  type Product,
  type Store,
  type Workspace,
  type Write,
} from "./schemas";
import {
  catalogItems,
  contents,
  knownStores,
  measureModels,
  measureToolOptions,
  measureExample,
  publicProductUrl,
  videoAccounts,
  type CatalogItem,
} from "./video-data";

type AuthApi = ReturnType<typeof createAuthApi>;
type VideoUser = User & {
  password: string;
  createdAt: string;
  deleted?: boolean;
};
type Entry = {
  product: Product;
  plans: Plan[];
  writes: Write[];
  // 고정 자료의 상품 내용 이름. 직접 입력한 원본은 상품명이 같을 때만 연결한다.
  content: string | null;
  // 지금까지 판매자에게 물은 정보. 한 번에 두 개까지만 묻는다.
  asked: FactKey[];
  prepareJobId: number | null;
  // 정비 전 자동 진단 준비 작업(질문 세트·B0 회차 등록).
  baselineJobId?: number | null;
  planJobs: Record<number, number>;
};
type Task =
  | { kind: "collect"; jobId: number; shopId: number; no: string; at: number }
  | { kind: "catalog"; jobId: number; shopId: number; at: number }
  | { kind: "prepare"; jobId: number; productId: number; at: number }
  | { kind: "baseline"; jobId: number; productId: number; at: number }
  | {
      kind: "apply" | "rollback";
      jobId: number;
      productId: number;
      planId: number;
      at: number;
      // 자동 진행으로 반영했으면 끝난 뒤 공개 확인까지 이어 간다.
      auto?: boolean;
    }
  | { kind: "measure"; runId: number; at: number }
  // 운영자 차례를 대신 진행한다.
  | { kind: "verify"; shopId: number; at: number }
  | {
      kind: "operator";
      step: "apply" | "publish" | "measure";
      productId: number;
      planId: number;
      at: number;
    };
type State = {
  version: number;
  seq: number;
  users: VideoUser[];
  signup: { email: string; password: string } | null;
  social: { provider: "google" | "kakao"; email: string | null } | null;
  shops: Store[];
  entries: Entry[];
  sets: MeasureSet[];
  runs: MeasureRun[];
  jobs: Job[];
  tasks: Task[];
  catalogs: Record<number, Catalog>;
};

// 자료 모양을 바꾸면 올린다. 이전 자료는 버리고 처음 자료로 다시 시작한다.
const VERSION = 2;
const stateKey = "seelo-video-state";
const sessionKey = "seelo-video-user";
// 진행 시간(ms). 화면에서 진행 중 상태가 보일 만큼만 둔다.
const timing = {
  collect: 2600,
  catalog: 2400,
  prepare: 6500,
  apply: 4500,
  rollback: 3500,
  measure: 6000,
  // 정비 전 자동 진단의 질문 만들기.
  baseline: 3000,
  // 운영자 차례: 권한 확인, 승인 뒤 반영 시작, 반영 뒤 공개 확인, 공개 확인 뒤 정비 후 측정 시작.
  verify: 4000,
  review: 3500,
  publish: 3000,
  followUp: 1500,
};
// 서버 commerce_baseline과 같은 이름·회차·반복 수.
const autoSetName = "정비 전 자동 진단";
const autoRepeats = 5;
const measureProviders = ["openai", "gemini"] as const;
// 새 가입 시연에 쓰는 이메일. 앞에서부터 아직 없는 것을 고른다.
const signupEmails = [
  "hello@nurigyeol.kr",
  "shop@nurigyeol.kr",
  "team@nurigyeol.kr",
  "contact@nurigyeol.kr",
];
const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
const copy = <T>(value: T): T => structuredClone(value);
const iso = (time = Date.now()) => new Date(time).toISOString();
const daysAgo = (days: number, hours = 0) =>
  iso(Date.now() - days * 86_400_000 - hours * 3_600_000);
const unique = <T>(items: T[]) => [...new Set(items)];
const fingerprint = (value: string) => {
  let result = 0;
  for (const char of value) result = (result * 31 + char.charCodeAt(0)) >>> 0;
  return result.toString(16).padStart(64, "0");
};
const notFound = (): never => {
  throw new ApiError(404, "NOT_FOUND", "대상을 찾을 수 없습니다.");
};
const invalid = (message: string): never => {
  throw new ApiError(422, "COMMERCE_INVALID", message);
};

// 관리자 화면 자동화(기본 방식)에서 입력 칸을 설정한 필드. 서버 selectors 설정과 같다.
const browserFields: Record<Platform, Field[]> = {
  cafe24: [
    "description",
    "summary_description",
    "simple_description",
    "seo.meta_title",
    "seo.meta_description",
    "seo.meta_keywords",
  ],
  smartstore: ["description"],
};
function support(platform: Platform, mode: EditingMode): FieldSupport {
  const manual: Field[] = platform === "smartstore" ? ["attributes"] : [];
  const automatic = allowedFields[platform]
    .filter(
      (field) =>
        !manual.includes(field) &&
        (mode === "api" || browserFields[platform].includes(field)),
    )
    .sort();
  return {
    mode,
    automatic,
    manual,
    unavailable: allowedFields[platform]
      .filter((field) => !automatic.includes(field) && !manual.includes(field))
      .map((field) => ({
        field,
        reason:
          mode === "browser"
            ? "browser_field_not_configured"
            : "api_field_not_supported",
      })),
    conditions:
      mode === "api" && platform === "smartstore"
        ? { description: "editor_conversion_approval" }
        : {},
  };
}
// 서버 commerce.recommended_fields와 같다. 본문은 항상, 짧은 설명은 비어 있을 때만.
function recommended(automatic: Field[], current: Record<string, string>) {
  const fields: Field[] = automatic.includes("description")
    ? ["description"]
    : [];
  for (const field of [
    "summary_description",
    "simple_description",
    "seo.meta_description",
  ] as Field[])
    if (automatic.includes(field) && !(current[field] ?? "").trim())
      fields.push(field);
  return fields;
}

// 서버 commerce.facts_section·short_value와 같은 모양으로 정비안을 만든다.
const useKeys = new Set<FactKey>(["serving", "care", "storage", "allergens"]);
const escape = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const josa = (word: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 ? "은" : "는";
};
const clip = (value: string, limit: number) => {
  const text = value.split(/\s+/).join(" ");
  return text.length <= limit ? text : `${text.slice(0, limit - 1).trim()}…`;
};
function sourceLabel(fact: Fact) {
  if (fact.source === "owner_answer") return "판매자 확인";
  if (!fact.source_url) return "판매자 상품 정보";
  return new URL(fact.source_url).hostname.replace(/^www\./, "");
}
function summaryLine(name: string, keys: FactKey[], by: Map<FactKey, Fact>) {
  const head = keys
    .slice(0, 3)
    .map((key) => `${factNames[key]} ${by.get(key)!.value}`)
    .join(" · ");
  return [name.trim(), head].filter(Boolean).join(". ");
}
function factsSection(
  platform: Platform,
  name: string,
  keys: FactKey[],
  by: Map<FactKey, Fact>,
) {
  const plain = platform === "smartstore";
  const rows = (group: FactKey[]) =>
    plain
      ? group
          .map(
            (key) =>
              `<p>${escape(factNames[key])}: ${escape(by.get(key)!.value)} (출처: ${escape(sourceLabel(by.get(key)!))})</p>`,
          )
          .join("")
      : `<dl>${group
          .map(
            (key) =>
              `<dt>${escape(factNames[key])}</dt><dd>${escape(by.get(key)!.value)} (출처: <cite>${escape(sourceLabel(by.get(key)!))}</cite>)</dd>`,
          )
          .join("")}</dl>`;
  const spec = keys.filter((key) => !useKeys.has(key));
  const use = keys.filter((key) => useKeys.has(key));
  const out = [
    '<section data-seelo="product-facts"><h2>상품 정보</h2>',
    `<p>${escape(summaryLine(name, keys, by))}</p>`,
  ];
  if (spec.length) out.push(`<h3>상품 사양</h3>${rows(spec)}`);
  if (use.length) out.push(`<h3>사용·보관·주의</h3>${rows(use)}`);
  const answered = keys.filter((key) => by.get(key)!.source === "owner_answer");
  if (answered.length) {
    out.push("<h3>자주 묻는 질문</h3>");
    for (const key of answered)
      out.push(
        `<p>Q. ${escape(factNames[key])}${josa(factNames[key])} 어떻게 되나요?</p><p>A. ${escape(by.get(key)!.value)}</p>`,
      );
  }
  if (!plain) {
    const quotes = unique(
      keys
        .map((key) => by.get(key)!)
        .filter((fact) => fact.source !== "owner_answer")
        .map(
          (fact) =>
            `<p><cite>${escape(sourceLabel(fact))}</cite>: “${escape(clip(fact.quote, 300))}”</p>`,
        ),
    );
    if (quotes.length)
      out.push(
        `<details><summary>자료 원문 보기</summary>${quotes.join("")}</details>`,
      );
  }
  out.push("</section>");
  return out.join("");
}
function shortValue(
  field: Field,
  name: string,
  keys: FactKey[],
  by: Map<FactKey, Fact>,
) {
  const value = (key: FactKey) => by.get(key)!.value.trim();
  if (field === "seo.meta_title") {
    const parts = [name.trim().slice(0, 60)];
    for (const key of keys)
      if ([...parts, value(key)].join(" | ").length <= 60)
        parts.push(value(key));
    return parts.join(" | ");
  }
  if (field === "seo.meta_description" || field === "simple_description")
    return clip(
      summaryLine(name, keys, by),
      field === "seo.meta_description" ? 155 : 255,
    );
  if (field === "seo.meta_keywords") {
    const words = [name.trim()];
    for (const key of keys)
      if (value(key).length <= 30 && !words.includes(value(key)))
        words.push(value(key));
    const selected: string[] = [];
    for (const word of words)
      if ([...selected, word].join(",").length <= 255) selected.push(word);
    return selected.join(",");
  }
  const limit = field === "summary_description" ? 50 : 255;
  const selected: string[] = [];
  for (const key of keys) {
    const line = `${factNames[key]}: ${value(key)}`;
    if ([...selected, line].join(" · ").length <= limit) selected.push(line);
  }
  return selected.join(" · ");
}
const sectionPattern =
  /<section data-seelo="product-facts">[\s\S]*?<\/section>/;

// 측정 결과. 정비를 반영한 뒤에는 발견·추천·인용이 늘어난 값으로 정한다.
// 같은 입력이면 같은 값(0~1)을 낸다. FNV-1a 해시에 섞기 단계를 더했다.
function pseudo(...parts: (string | number)[]) {
  let hash = 2166136261;
  for (const char of parts.join(":")) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x2c1b3c6d);
  hash ^= hash >>> 12;
  return (hash >>> 0) / 4294967296;
}
function measureCounts(
  run: MeasureRun,
  queries: string[],
): [number, number, number][] {
  const after = run.planId !== null;
  const base =
    run.condition.provider === "openai"
      ? after
        ? 0.62
        : 0.12
      : after
        ? 0.46
        : 0.06;
  const repeats = run.condition.repeats;
  return queries.map((query) => {
    const jitter = pseudo(run.id, query, "i") - 0.5;
    const identified = Math.max(
      0,
      Math.min(repeats, Math.round(repeats * base + jitter * 1.6)),
    );
    const recommended = Math.max(
      0,
      identified - (pseudo(run.id, query, "r") < (after ? 0.45 : 0.8) ? 1 : 0),
    );
    const cited = after
      ? Math.max(0, recommended - (pseudo(run.id, query, "c") < 0.5 ? 1 : 0))
      : 0;
    return [identified, recommended, cited];
  });
}
function summarizeRun(
  queries: { id: string; family: string }[],
  repeats: number,
  counts: [number, number, number][] | null,
): MeasureRun["summary"] {
  const rows = queries.map((query, index) => ({
    queryId: query.id,
    family: query.family,
    planned: repeats,
    valid: counts ? repeats : 0,
    missing: 0,
    failedAttempts: 0,
    identified: counts?.[index][0] ?? 0,
    recommended: counts?.[index][1] ?? 0,
    cited: counts?.[index][2] ?? 0,
  }));
  const sum = (key: "identified" | "recommended" | "cited") =>
    rows.reduce((total, row) => total + row[key], 0);
  const valid = counts ? rows.length * repeats : 0;
  return {
    queries: rows,
    totals: {
      planned: rows.length * repeats,
      valid,
      missing: 0,
      identified: sum("identified"),
      recommended: sum("recommended"),
      cited: sum("cited"),
      rates: {
        identified: valid ? sum("identified") / valid : null,
        recommended: valid ? sum("recommended") / valid : null,
        cited: valid ? sum("cited") / valid : null,
      },
    },
  };
}

// 저장소를 못 쓰는 환경(사생활 보호 창 등)에서는 메모리에만 둔다.
let memory: string | null = null;
let memorySession: number | null = null;
// undefined는 저장소를 쓸 수 없다는 뜻이다. null은 아직 자료가 없다는 뜻이다.
function readRaw(): string | null | undefined {
  try {
    return localStorage.getItem(stateKey);
  } catch {
    return undefined;
  }
}
function parseState(text: string | null): State | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as State;
    return value.version === VERSION ? value : null;
  } catch {
    return null;
  }
}
function writeRaw(text: string) {
  memory = text;
  try {
    localStorage.setItem(stateKey, text);
  } catch {
    // 저장하지 못해도 지금 탭에서는 계속 진행한다.
  }
}
function readSession(): number | null {
  try {
    const raw = sessionStorage.getItem(sessionKey);
    return raw ? Number(raw) : null;
  } catch {
    return memorySession;
  }
}
function writeSession(id: number | null) {
  memorySession = id;
  try {
    if (id === null) sessionStorage.removeItem(sessionKey);
    else sessionStorage.setItem(sessionKey, String(id));
  } catch {
    // 저장하지 못해도 지금 탭에서는 로그인 상태를 유지한다.
  }
}
// 촬영을 처음 상태로 돌린다. 모든 탭의 자료와 이 탭의 로그인을 지운다.
export function resetVideoDemo() {
  memory = null;
  memorySession = null;
  try {
    localStorage.removeItem(stateKey);
  } catch {
    // 지울 수 없으면 새로 만든 자료로 덮어쓴다.
  }
  writeSession(null);
}

// instant는 시험용이다. 지연 없이 답하고, 진행 중 작업은 다음 조회에서 끝난다.
export function createVideoBackend({ instant = false } = {}) {
  const sleep = (ms: number) => (instant ? Promise.resolve() : wait(ms));
  const after = (key: keyof typeof timing) =>
    Date.now() + (instant ? 0 : timing[key]);
  // 읽기·쓰기 모두 저장소의 최신 자료로 한다. 다른 탭에서 바꾼 내용도 바로 보인다.
  // 바뀐 것이 있을 때만 저장한다. 저장하면 다른 탭이 storage 이벤트로 화면을 새로 받는다.
  function use<T>(fn: (state: State) => T): T {
    const raw = readRaw();
    const text = raw === undefined ? memory : raw;
    const state = parseState(text) ?? seed();
    const ticked = tick(state);
    const result = fn(state);
    const next = JSON.stringify(state);
    if (next !== text) writeRaw(next);
    schedule(state);
    // 시간이 다 된 작업을 끝냈으면 이 탭의 화면도 새로 받는다(다른 탭은 storage 이벤트로 받는다).
    if (ticked) setTimeout(notify, 0);
    return copy(result);
  }
  // 저장하지 않고 읽기만 한다. 화면이 그릴 때 미리 채울 값을 고르는 데 쓴다.
  function peek<T>(fn: (state: State) => T): T {
    const raw = readRaw();
    return fn(parseState(raw === undefined ? memory : raw) ?? seed());
  }
  // 진행 중 작업이 끝날 시각에 맞춰 다시 확인한다. 화면이 조회하지 않아도 대기 화면이 다음 단계로 넘어간다.
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((callback) => callback());
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timerAt = Number.POSITIVE_INFINITY;
  function schedule(state: State) {
    if (instant) return;
    const at = state.tasks.reduce(
      (soonest, task) => Math.min(soonest, task.at),
      Number.POSITIVE_INFINITY,
    );
    if (!Number.isFinite(at) || at >= timerAt) return;
    if (timer !== undefined) clearTimeout(timer);
    timerAt = at;
    timer = setTimeout(
      () => {
        timer = undefined;
        timerAt = Number.POSITIVE_INFINITY;
        use(() => undefined);
      },
      Math.max(0, at - Date.now()) + 30,
    );
  }
  const next = (state: State) => ++state.seq;
  const user = (state: State) => {
    const id = readSession();
    return state.users.find((value) => value.id === id && !value.deleted);
  };
  const publicUser = (value: VideoUser): User => ({
    id: value.id,
    email: value.email,
    role: value.role,
    provider: value.provider,
    hasStore: false,
  });
  const shopOf = (state: State, id: number) =>
    state.shops.find((shop) => shop.id === id) ?? notFound();
  const entryOf = (state: State, productId: number) =>
    state.entries.find((entry) => entry.product.id === productId) ?? notFound();
  const jobOf = (state: State, id: number | null | undefined) =>
    id ? (state.jobs.find((job) => job.id === id) ?? null) : null;
  function newJob(
    state: State,
    kind: Job["kind"],
    shopId: number,
    productId: number | null = null,
    planId: number | null = null,
  ): Job {
    const job: Job = {
      id: next(state),
      shopId,
      productId,
      planId,
      kind,
      status: "running",
      errorCode: null,
      result: {},
      stale: false,
      createdAt: iso(),
      startedAt: iso(),
      finishedAt: null,
    };
    state.jobs.push(job);
    return job;
  }
  function finishJob(
    job: Job,
    result: Record<string, unknown>,
    errorCode: string | null = null,
  ) {
    job.status = errorCode ? "failed" : "succeeded";
    job.errorCode = errorCode;
    job.result = result;
    job.finishedAt = iso();
  }
  function findItem(platform: Platform, shop: string, no: string) {
    return catalogItems.find(
      (item) =>
        item.platform === platform &&
        item.shop === shop &&
        (item.no === no || item.publicNo === no),
    );
  }
  function addEntry(
    state: State,
    store: Store,
    input: {
      externalId: string;
      name: string;
      identity: string;
      fields: Record<string, string>;
    },
    source: Product["snapshotSource"],
    content: string | null,
    collectedAt = iso(),
  ): Entry {
    const product: Product = {
      id: next(state),
      shopId: store.id,
      externalId: input.externalId,
      name: input.name,
      identity: input.identity,
      fields: input.fields,
      snapshotHash: fingerprint(JSON.stringify(input)),
      snapshotSource: source,
      facts: [],
      collectedAt,
      fieldSupport: store.fieldSupport,
    };
    const entry: Entry = {
      product,
      plans: [],
      writes: [],
      content,
      asked: [],
      prepareJobId: null,
      planJobs: {},
    };
    state.entries.push(entry);
    return entry;
  }
  // 관리 화면에서 읽은 원본. 카페24는 짧은 설명·SEO 칸도 함께 읽는다.
  function itemFields(store: Store, item: CatalogItem): Record<string, string> {
    const content = contents[item.content];
    if (store.platform === "smartstore")
      return { description: content.smartstore };
    return {
      description: content.cafe24,
      summary_description: "",
      simple_description: "",
      "seo.meta_title": content.name.split(" ").slice(0, 2).join(" "),
      "seo.meta_description": "",
      "seo.meta_keywords": content.name.split(" ").slice(1, 3).join(","),
    };
  }
  function collect(state: State, store: Store, item: CatalogItem) {
    const existing = state.entries.find(
      (entry) =>
        entry.product.shopId === store.id &&
        entry.product.externalId === item.no,
    );
    if (existing) return existing;
    const content = contents[item.content];
    return addEntry(
      state,
      store,
      {
        externalId: item.no,
        name: content.name,
        identity: content.identity,
        fields: itemFields(store, item),
      },
      store.editingMode === "browser" ? "browser" : "api",
      item.content,
    );
  }
  // AI 자료 조사. 공개 자료에서 찾은 사실을 기존 사실·판매자 답변에 합친다.
  function research(entry: Entry) {
    const found = entry.content ? contents[entry.content].research : [];
    const facts: Fact[] = found.map((item) => ({
      key: item.key,
      value: item.value,
      identity: entry.product.identity,
      source_url: item.source,
      quote: item.quote,
      ...(item.quantities ? { quantities: item.quantities } : {}),
    }));
    entry.product.facts = [
      ...entry.product.facts.filter(
        (fact) => !facts.some((item) => item.key === fact.key),
      ),
      ...facts,
    ];
    sortFacts(entry);
  }
  // 확인한 정보는 구매 판단 순서(상품 내용의 order)로 보여 준다.
  function sortFacts(entry: Entry) {
    const order = entry.content ? contents[entry.content].order : [];
    const rank = (key: FactKey) =>
      order.includes(key) ? order.indexOf(key) : order.length;
    entry.product.facts.sort((a, b) => rank(a.key) - rank(b.key));
  }
  function answer(entry: Entry, answers: Partial<Record<FactKey, string>>) {
    for (const [key, value] of Object.entries(answers)) {
      if (!value?.trim()) continue;
      entry.product.facts = [
        ...entry.product.facts.filter((fact) => fact.key !== key),
        {
          key: key as FactKey,
          value: value.trim(),
          identity: entry.product.identity,
          source_url: null,
          quote: value.trim(),
          source: "owner_answer",
        },
      ];
    }
    sortFacts(entry);
  }
  // 서버 commerce.draft와 같은 규칙: 사실이 있으면 정비안, 필요한 정보가 없으면 두 개까지 질문.
  function generate(
    state: State,
    entry: Entry,
    store: Store,
    input: {
      fields?: Field[];
      requiredFacts?: FactKey[];
      useAi?: boolean;
    } = {},
  ): Plan {
    const { product } = entry;
    const content = entry.content ? contents[entry.content] : null;
    const by = new Map(product.facts.map((fact) => [fact.key, fact]));
    const keys = unique([
      ...(content?.order ?? []),
      ...product.facts.map((fact) => fact.key),
    ]).filter((key) => by.has(key));
    const required = input.requiredFacts?.length
      ? input.requiredFacts
      : (content?.required ?? ["material", "size", "care"]);
    const missing = unique(required.filter((key) => !by.has(key)));
    const outstanding = entry.asked.filter((key) => missing.includes(key));
    const candidates = missing.filter((key) => !entry.asked.includes(key));
    entry.asked = unique([
      ...entry.asked,
      ...candidates.slice(0, Math.max(0, 2 - outstanding.length)),
    ]);
    const deferred = missing.map((key) => `fact:${key}`);
    const fields =
      input.fields ??
      recommended(product.fieldSupport.automatic, product.fields);
    const evidence = keys.map((key) => by.get(key)!);
    const changes: Plan["changes"] = [];
    for (const field of unique(fields)) {
      const before = product.fields[field] ?? "";
      if (!keys.length) {
        deferred.push(field);
        continue;
      }
      let proposed: string;
      if (field === "description" || field === "mobile_description") {
        const section = factsSection(store.platform, product.name, keys, by);
        proposed = sectionPattern.test(before)
          ? before.replace(sectionPattern, section)
          : `${before}\n${section}`;
      } else if (field === "attributes")
        proposed = JSON.stringify(
          Object.fromEntries(keys.map((key) => [key, by.get(key)!.value])),
        );
      else proposed = before || shortValue(field, product.name, keys, by);
      if (!proposed || proposed === before) continue;
      changes.push({
        field,
        before,
        proposed,
        evidence: copy(evidence),
        method: field === "attributes" ? "manual" : product.fieldSupport.mode,
        reason: null,
      });
    }
    for (const plan of entry.plans)
      if (["draft", "no_changes"].includes(plan.status))
        plan.status = "superseded";
    const plan: Plan = {
      id: next(state),
      productId: product.id,
      status: changes.length ? "draft" : "no_changes",
      snapshotHash: product.snapshotHash,
      changes,
      questions: entry.asked
        .filter((key) => missing.includes(key))
        .map((key) => ({
          field: key,
          text: `이 상품의 ${factNames[key]} 정보를 알려 주세요.`,
        })),
      deferred,
      modelId: input.useAi === false ? null : "gpt-6.2-sol",
      approvedAt: null,
      appliedAt: null,
      publication: {},
    };
    entry.plans.push(plan);
    return plan;
  }
  function approve(plan: Plan, store: Store, fields?: Field[], at = iso()) {
    plan.status = "approved";
    plan.approvedAt = at;
    plan.approval = {
      fields: fields ?? plan.changes.map((change) => change.field),
      editorConversionConfirmed: false,
      approvedBy: store.ownerId,
      approvedRole: "owner",
    };
  }
  function record(
    state: State,
    entry: Entry,
    plan: Plan,
    action: "apply" | "rollback",
    at = iso(),
  ) {
    const changes = approvedChanges(plan);
    entry.writes.push({
      id: next(state),
      planId: plan.id,
      action,
      status: plan.status,
      before: Object.fromEntries(
        changes.map((change) => [
          change.field,
          action === "apply" ? change.before : change.proposed,
        ]),
      ),
      after: Object.fromEntries(
        changes.map((change) => [
          change.field,
          action === "apply" ? change.proposed : change.before,
        ]),
      ),
      errorCode: null,
      createdAt: at,
    });
  }
  function publish(plan: Plan, store: Store, product: Product, at = iso()) {
    plan.publication = {
      pc_url: publicProductUrl(
        store.platform,
        store.externalId,
        product.externalId,
      ),
      mobile_url: publicProductUrl(
        store.platform,
        store.externalId,
        product.externalId,
        true,
      ),
      pc_matches: true,
      mobile_matches: true,
      note: "PC·모바일 상세페이지 하단에 상품 정보 영역이 보이는 것을 확인",
      checked_by: 2,
      checked_at: at,
      method: "operator_observation",
    };
  }
  // 운영자가 위임을 확인했다. 관리 화면에 보이는 이름·ID를 남긴다.
  function verifyStore(
    store: Store,
    identity?: { storeName?: string; storeId?: string },
  ) {
    store.managerStatus = "verified";
    store.delegatedIdentity = {
      storeName: identity?.storeName || store.name,
      storeId: identity?.storeId || undefined,
      verifiedAt: iso(),
    };
    store.readVerifiedAt = iso();
    store.browserSession = { status: "ok", checkedAt: iso() };
  }
  // 쇼핑몰 반영·되돌리기 시작. 직접 수정 항목이 있으면 운영자 직접 수정으로 넘긴다.
  function startWrite(
    state: State,
    entry: Entry,
    store: Store,
    plan: Plan,
    action: "apply" | "rollback",
    auto = false,
  ) {
    if (
      action === "apply" &&
      approvedChanges(plan).some((change) => change.method === "manual")
    ) {
      plan.status = "manual_required";
      return;
    }
    if (action === "apply") plan.status = "applying";
    const job = newJob(state, action, store.id, entry.product.id, plan.id);
    entry.planJobs[plan.id] = job.id;
    state.tasks.push({
      kind: action,
      jobId: job.id,
      productId: entry.product.id,
      planId: plan.id,
      at: after(action),
      auto,
    });
  }
  // AI 노출 측정 회차 등록. 끝나는 시각에 결과를 채운다.
  function startRun(
    state: State,
    set: MeasureSet,
    input: {
      label: string;
      provider: (typeof measureProviders)[number];
      repeats: number;
    },
  ) {
    const entry = entryOf(state, set.productId);
    const applied = [...entry.plans]
      .sort((a, b) => b.id - a.id)
      .find((plan) => ["applied", "manual_recorded"].includes(plan.status));
    const job = newJob(
      state,
      "measure",
      entry.product.shopId,
      entry.product.id,
      applied?.id ?? null,
    );
    const repeats = Math.max(1, Math.min(5, input.repeats || 3));
    // 보고서는 등록 시각으로 정비 전·후 순서를 가린다. 같은 상품의 회차는 시각이 겹치지 않게 한다.
    const latest = Math.max(
      0,
      ...state.runs
        .filter((run) => run.productId === set.productId)
        .map((run) => Date.parse(run.createdAt)),
    );
    const run: MeasureRun = {
      id: next(state),
      setId: set.id,
      productId: set.productId,
      label: input.label,
      status: "running",
      condition: {
        provider: input.provider,
        model: measureModels[input.provider],
        toolOptions: measureToolOptions,
        repeats,
      },
      snapshotHash: entry.product.snapshotHash,
      planId: applied?.id ?? null,
      createdAt: iso(Math.max(Date.now(), latest + 1)),
      finishedAt: null,
      job,
      summary: summarizeRun(set.queries, repeats, null),
    };
    state.runs.push(run);
    state.tasks.push({ kind: "measure", runId: run.id, at: after("measure") });
    return run;
  }
  // 서버 after_collect와 같다: 새로 불러온 상품은 정비 전 자동 진단과 AI 조사를 함께 시작한다.
  function afterCollect(state: State, entry: Entry) {
    const productId = entry.product.id;
    if (
      entry.content &&
      !state.runs.some((run) => run.productId === productId)
    ) {
      const job = newJob(state, "measure", entry.product.shopId, productId);
      job.result = { stage: "baseline" };
      entry.baselineJobId = job.id;
      state.tasks.push({
        kind: "baseline",
        jobId: job.id,
        productId,
        at: after("baseline"),
      });
    }
    if (entry.plans.length || entry.prepareJobId) return;
    const job = newJob(state, "prepare", entry.product.shopId, productId);
    job.result = { stage: "research" };
    entry.prepareJobId = job.id;
    state.tasks.push({
      kind: "prepare",
      jobId: job.id,
      productId,
      at: after("prepare"),
    });
  }
  // 자동 진단 준비: 상품에 맞는 질문 세트를 만들고 공급자마다 B0 회차를 등록한다.
  function setupBaseline(state: State, entry: Entry, job: Job) {
    if (state.runs.some((run) => run.productId === entry.product.id)) {
      finishJob(job, { skipped: "already_measured" });
      return;
    }
    const content = contents[entry.content ?? ""];
    const set: MeasureSet = {
      id: next(state),
      productId: entry.product.id,
      name: autoSetName,
      commonSuffix: "웹에서 제품을 찾아 3개까지 소개해줘.",
      queries: (content?.measure ?? []).map((query) => ({
        ...query,
        family: "general",
      })),
      targets: { names: [entry.product.name], urls: [] },
      createdAt: iso(),
    };
    state.sets.push(set);
    const runs = measureProviders.map(
      (provider) =>
        startRun(state, set, { label: "B0", provider, repeats: autoRepeats })
          .id,
    );
    finishJob(job, {
      setId: set.id,
      runIds: runs,
      queries: set.queries.length,
      failedProviders: {},
    });
  }
  // 정비 후 측정: 정비 전 회차와 같은 질문 세트·조건으로 공급자마다 한 번씩 잰다.
  function followUp(state: State, entry: Entry) {
    const runs = state.runs.filter(
      (run) => run.productId === entry.product.id && run.status !== "failed",
    );
    for (const provider of measureProviders) {
      const before = runs
        .filter(
          (run) => run.planId === null && run.condition.provider === provider,
        )
        .sort((a, b) => b.id - a.id)[0];
      const set = state.sets.find((value) => value.id === before?.setId);
      if (!before || !set) continue;
      const done = runs.filter(
        (run) =>
          run.setId === set.id &&
          run.planId !== null &&
          run.condition.provider === provider,
      ).length;
      startRun(state, set, {
        label: `P${done + 1}`,
        provider,
        repeats: before.condition.repeats,
      });
    }
  }
  // 운영자 차례를 대신 진행한다. 그사이 운영자가 먼저 처리했으면 건너뛴다.
  function operatorStep(
    state: State,
    task: Extract<Task, { kind: "operator" }>,
  ) {
    const entry = state.entries.find(
      (value) => value.product.id === task.productId,
    );
    const plan = entry?.plans.find((value) => value.id === task.planId);
    const store =
      entry && state.shops.find((shop) => shop.id === entry.product.shopId);
    if (!entry || !plan || !store) return;
    if (task.step === "apply") {
      if (plan.status === "approved")
        startWrite(state, entry, store, plan, "apply", true);
    } else if (task.step === "publish") {
      if (plan.status !== "applied" || plan.publication.checked_at) return;
      publish(plan, store, entry.product);
      state.tasks.push({
        kind: "operator",
        step: "measure",
        productId: entry.product.id,
        planId: plan.id,
        at: after("followUp"),
      });
    } else if (
      plan.status === "applied" &&
      !state.runs.some((run) => run.planId === plan.id)
    )
      followUp(state, entry);
  }
  // 시간이 다 된 작업을 끝낸다. 화면이 조회할 때와 끝날 시각에 확인한다. 끝낸 작업이 있으면 true.
  function tick(state: State) {
    const now = Date.now();
    const due = state.tasks.filter((task) => task.at <= now);
    if (!due.length) return false;
    state.tasks = state.tasks.filter((task) => task.at > now);
    for (const task of due) {
      if (task.kind === "verify") {
        const store = state.shops.find((shop) => shop.id === task.shopId);
        if (store?.managerStatus === "invited")
          verifyStore(store, {
            storeName: store.name,
            storeId: store.externalId,
          });
        continue;
      }
      if (task.kind === "operator") {
        operatorStep(state, task);
        continue;
      }
      if (task.kind === "measure") {
        const run = state.runs.find((value) => value.id === task.runId);
        const set = state.sets.find((value) => value.id === run?.setId);
        if (!run || !set) continue;
        run.summary = summarizeRun(
          set.queries,
          run.condition.repeats,
          measureCounts(
            run,
            set.queries.map((query) => query.id),
          ),
        );
        run.status = "completed";
        run.finishedAt = iso();
        if (run.job) finishJob(run.job, { runId: run.id });
        const stored = jobOf(state, run.job?.id);
        if (stored) finishJob(stored, { runId: run.id });
        continue;
      }
      const job = jobOf(state, task.jobId);
      if (!job) continue;
      if (task.kind === "collect") {
        const store = state.shops.find((shop) => shop.id === task.shopId);
        const item =
          store && findItem(store.platform, store.externalId, task.no);
        if (!store || !item) finishJob(job, {}, "browser_read_failed");
        else {
          const known = state.entries.length;
          const entry = collect(state, store, item);
          job.productId = entry.product.id;
          finishJob(job, { productId: entry.product.id });
          if (state.entries.length > known) afterCollect(state, entry);
        }
      } else if (task.kind === "baseline") {
        const entry = state.entries.find(
          (value) => value.product.id === task.productId,
        );
        if (entry) setupBaseline(state, entry, job);
      } else if (task.kind === "catalog") {
        const store = state.shops.find((shop) => shop.id === task.shopId);
        if (store)
          state.catalogs[store.id] = {
            items: catalogItems
              .filter(
                (item) =>
                  item.platform === store.platform &&
                  item.shop === store.externalId,
              )
              .map((item) => ({
                productNo: item.no,
                name: contents[item.content].name,
                importedProductId: null,
              })),
            collectedAt: iso(),
            truncated: false,
            scope: "platform",
          };
        finishJob(job, {});
      } else if (task.kind === "prepare") {
        const entry = state.entries.find(
          (value) => value.product.id === task.productId,
        );
        const store = entry && shopOf(state, entry.product.shopId);
        if (!entry || !store) continue;
        research(entry);
        const plan = generate(state, entry, store, { useAi: true });
        finishJob(job, {
          planId: plan.id,
          planStatus: plan.status,
          questions: plan.questions.length,
          stage: "done",
        });
      } else {
        const entry = state.entries.find(
          (value) => value.product.id === task.productId,
        );
        const plan = entry?.plans.find((value) => value.id === task.planId);
        const store = entry && shopOf(state, entry.product.shopId);
        if (!entry || !plan || !store) continue;
        plan.status = task.kind === "apply" ? "applied" : "rolled_back";
        plan.appliedAt = iso();
        plan.publication = {};
        record(state, entry, plan, task.kind);
        store.writeVerifiedAt = iso();
        finishJob(job, { planStatus: plan.status });
        if (task.kind === "apply" && task.auto)
          state.tasks.push({
            kind: "operator",
            step: "publish",
            productId: entry.product.id,
            planId: plan.id,
            at: after("publish"),
          });
      }
    }
    return true;
  }
  // AI 준비 작업의 단계. 화면의 진행 표시(자료 조사 → 필요한 정보 판단 → 정비안 만들기)에 쓴다.
  function stageOf(state: State, job: Job) {
    if (job.kind !== "prepare" || job.status !== "running") return job;
    const task = state.tasks.find(
      (value) => value.kind === "prepare" && value.jobId === job.id,
    );
    if (!task) return job;
    const progress = 1 - (task.at - Date.now()) / Math.max(1, timing.prepare);
    return {
      ...job,
      result: {
        ...job.result,
        stage:
          progress < 0.45 ? "research" : progress < 0.72 ? "needs" : "plan",
      },
    };
  }
  function productView(state: State, entry: Entry): Product {
    const job = jobOf(state, entry.prepareJobId);
    return {
      ...entry.product,
      prepareJob: job ? stageOf(state, job) : null,
      baselineJob: jobOf(state, entry.baselineJobId),
      automaticWritesEnabled: true,
    };
  }
  function workspace(state: State, entry: Entry): Workspace {
    const store = shopOf(state, entry.product.shopId);
    const latest = latestPlan({
      store,
      product: entry.product,
      plans: entry.plans,
      writes: [],
    });
    return {
      store,
      product: productView(state, entry),
      plans: entry.plans.map((plan) => ({
        ...plan,
        job: jobOf(state, entry.planJobs[plan.id]),
      })),
      writes: entry.writes.filter((write) => write.planId === latest?.id),
    };
  }
  function summarize(state: State, entry: Entry): Product["summary"] {
    const plan = [...entry.plans].sort((a, b) => b.id - a.id)[0];
    const runs = state.runs.filter((run) => run.productId === entry.product.id);
    const finished = runs.filter((run) =>
      ["completed", "partial"].includes(run.status),
    );
    const key = (run: MeasureRun) =>
      [run.setId, run.condition.provider, run.condition.repeats].join("|");
    const baselines = new Set(
      finished.filter((run) => run.planId === null).map(key),
    );
    const job = jobOf(state, entry.prepareJobId);
    const setup = jobOf(state, entry.baselineJobId);
    return {
      planId: plan?.id ?? null,
      planStatus: plan?.status ?? null,
      questions: plan?.questions.length ?? 0,
      published: Boolean(
        plan?.publication.pc_matches &&
        plan.publication.mobile_matches &&
        plan.publication.checked_at,
      ),
      prepare: job ? { status: job.status, stale: false } : null,
      measure: {
        runs: runs.length,
        latestStatus: [...runs].sort((a, b) => b.id - a.id)[0]?.status ?? null,
        baseline: baselines.size > 0,
        followUp: finished.some(
          (run) => run.planId !== null && baselines.has(key(run)),
        ),
        setup: setup
          ? {
              status: setup.status,
              stale: false,
              errorCode: setup.errorCode,
            }
          : null,
      },
    };
  }
  function storeView(store: Store): Store {
    return {
      ...store,
      fieldSupport: support(store.platform, store.editingMode),
    };
  }
  function viewer(state: State) {
    return user(state);
  }

  // 처음 자료. 누리결(스토어 없음, 촬영에서 직접 연결), 달빛팬트리(보고서·질문·운영자 반영 대기), 포레담(권한 확인 대기).
  function seed(): State {
    const state: State = {
      version: VERSION,
      seq: 100,
      users: [],
      signup: null,
      social: null,
      shops: [],
      entries: [],
      sets: [],
      runs: [],
      jobs: [],
      tasks: [],
      catalogs: {},
    };
    const ids: Record<string, number> = {
      nurigyeol: 1,
      operator: 2,
      dalbit: 3,
      foredam: 4,
    };
    state.users = videoAccounts.map((account, index) => ({
      id: ids[account.key],
      email: account.email,
      password: account.password,
      role: account.role,
      provider: "email",
      hasStore: false,
      createdAt: daysAgo(40 - index * 6),
    }));
    const shop = (
      platform: Platform,
      externalId: string,
      ownerId: number,
      managerStatus: Store["managerStatus"],
      verifiedDays = 20,
    ): Store => {
      const known = knownStores.find(
        (value) =>
          value.platform === platform && value.externalId === externalId,
      );
      const store: Store = {
        id: next(state),
        ownerId,
        platform,
        externalId,
        shopNo: 1,
        name: known?.name ?? externalId,
        managerStatus,
        apiStatus: "not_connected",
        readVerifiedAt:
          managerStatus === "verified" ? daysAgo(verifiedDays) : null,
        writeVerifiedAt: null,
        automaticWritesEnabled: true,
        editingMode: "browser",
        fieldSupport: support(platform, "browser"),
        browserRunner: "worker",
        browserSession:
          managerStatus === "verified"
            ? { status: "ok", checkedAt: daysAgo(0, 2) }
            : null,
        delegatedIdentity:
          managerStatus === "verified"
            ? {
                storeName: known?.name ?? externalId,
                storeId: externalId,
                verifiedAt: daysAgo(verifiedDays),
              }
            : null,
      };
      state.shops.push(store);
      return store;
    };
    const item = (platform: Platform, store: string, no: string) =>
      findItem(platform, store, no)!;
    const prepared = (entry: Entry, at: string) => {
      const job = newJob(
        state,
        "prepare",
        entry.product.shopId,
        entry.product.id,
      );
      job.createdAt = at;
      job.startedAt = at;
      finishJob(job, { stage: "done" });
      job.finishedAt = at;
      entry.prepareJobId = job.id;
    };
    // 누리결(주인공)은 스토어 없이 시작한다. 촬영에서 직접 연결한다.
    const dalbit = shop("cafe24", "dalbitpantry", ids.dalbit, "verified", 30);
    const dalbitSmart = shop(
      "smartstore",
      "dalbitpantry",
      ids.dalbit,
      "verified",
      9,
    );
    shop("smartstore", "foredam_tea", ids.foredam, "invited");

    // 달빛팬트리 누룽지: 반영·공개 확인·정비 전후 측정까지 끝났다. 보고서를 보여 준다.
    const nurungji = collect(
      state,
      dalbit,
      item("cafe24", "dalbitpantry", "112"),
    );
    nurungji.product.collectedAt = daysAgo(14);
    research(nurungji);
    answer(nurungji, contents.nurungji.answers);
    prepared(nurungji, daysAgo(13));
    const nurungjiPlan = generate(state, nurungji, dalbit);
    approve(nurungjiPlan, dalbit, undefined, daysAgo(8, 5));
    nurungjiPlan.status = "applied";
    nurungjiPlan.appliedAt = daysAgo(7, 22);
    record(state, nurungji, nurungjiPlan, "apply", daysAgo(7, 22));
    publish(nurungjiPlan, dalbit, nurungji.product, daysAgo(7, 20));
    // 달빛팬트리 땅콩버터: AI가 조사한 뒤 질문 두 개를 남겼다.
    const peanut = collect(
      state,
      dalbit,
      item("cafe24", "dalbitpantry", "118"),
    );
    peanut.product.collectedAt = daysAgo(2, 4);
    research(peanut);
    prepared(peanut, daysAgo(2, 3));
    generate(state, peanut, dalbit);
    // 달빛팬트리(카페24): 사장님이 승인했고 운영자 반영을 기다린다.
    const granola = collect(
      state,
      dalbit,
      item("cafe24", "dalbitpantry", "105"),
    );
    granola.product.collectedAt = daysAgo(3);
    research(granola);
    answer(granola, contents.granola.answers);
    prepared(granola, daysAgo(2, 20));
    approve(generate(state, granola, dalbit), dalbit, undefined, daysAgo(0, 5));
    // 달빛팬트리(스마트스토어): 상품 속성은 운영자가 판매자센터에서 직접 고친다.
    const granolaSmart = collect(
      state,
      dalbitSmart,
      item("smartstore", "dalbitpantry", "8801237745"),
    );
    granolaSmart.product.collectedAt = daysAgo(3);
    research(granolaSmart);
    answer(granolaSmart, contents.granola.answers);
    prepared(granolaSmart, daysAgo(2, 20));
    const manual = generate(state, granolaSmart, dalbitSmart, {
      fields: ["description", "attributes"],
    });
    approve(manual, dalbitSmart, undefined, daysAgo(0, 6));
    manual.status = "manual_required";

    // AI 노출 측정. 누룽지는 정비 전(B0)·정비 후(P1)가 있어 보고서가 나온다.
    const measureSet = (
      productId: number,
      name: string,
      queries: { id: string; question: string }[],
      target: string,
      days: number,
    ) => {
      const set: MeasureSet = {
        id: next(state),
        productId,
        name,
        commonSuffix: "웹에서 제품을 찾아 3개까지 소개해줘.",
        queries: queries.map((query) => ({ ...query, family: "general" })),
        targets: { names: [target], urls: [] },
        createdAt: daysAgo(days),
      };
      state.sets.push(set);
      return set;
    };
    const fixedRun = (
      set: MeasureSet,
      provider: "openai" | "gemini",
      label: string,
      planId: number | null,
      days: number,
      counts: [number, number, number][],
    ) => {
      const product = entryOf(state, set.productId).product;
      state.runs.push({
        id: next(state),
        setId: set.id,
        productId: set.productId,
        label,
        status: "completed",
        condition: {
          provider,
          model: measureModels[provider],
          toolOptions: measureToolOptions,
          repeats: 3,
        },
        snapshotHash: product.snapshotHash,
        planId,
        createdAt: daysAgo(days),
        finishedAt: daysAgo(days, -1),
        job: null,
        summary: summarizeRun(set.queries, 3, counts),
      });
    };
    const nurungjiSet = measureSet(
      nurungji.product.id,
      "누룽지 기본 질문",
      contents.nurungji.measure,
      nurungji.product.name,
      12,
    );
    fixedRun(nurungjiSet, "openai", "B0", null, 11, [
      [1, 0, 0],
      [0, 0, 0],
      [1, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]);
    fixedRun(nurungjiSet, "gemini", "B0", null, 11, [
      [0, 0, 0],
      [1, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]);
    fixedRun(nurungjiSet, "openai", "P1", nurungjiPlan.id, 2, [
      [3, 2, 2],
      [2, 1, 1],
      [2, 2, 1],
      [1, 1, 0],
      [2, 1, 1],
    ]);
    fixedRun(nurungjiSet, "gemini", "P1", nurungjiPlan.id, 2, [
      [2, 1, 1],
      [1, 1, 0],
      [2, 1, 1],
      [1, 0, 0],
      [1, 1, 0],
    ]);
    return state;
  }

  // 화면이 기다리는 느낌을 주는 짧은 지연. 조회는 짧게, 저장은 조금 길게.
  const read = async <T>(fn: (state: State) => T) => {
    await sleep(120);
    return use(fn);
  };
  const write = async <T>(fn: (state: State) => T, wait = 450) => {
    await sleep(wait);
    return use(fn);
  };
  const ownerCheck = (state: State, store: Store) => {
    const current = viewer(state);
    if (!current)
      throw new ApiError(401, "UNAUTHORIZED", "로그인이 필요합니다.");
    if (current.role !== "admin" && store.ownerId !== current.id) notFound();
    return current;
  };

  const gateway: CommerceGateway = {
    stores: () =>
      read((state) => {
        const current = viewer(state);
        return state.shops
          .filter((shop) => shop.ownerId === current?.id)
          .map((shop) => storeView(shop));
      }),
    store: (id) =>
      read((state) => {
        const store = shopOf(state, id);
        ownerCheck(state, store);
        return storeView(store);
      }),
    addStore: (input) =>
      write((state) => {
        const current = viewer(state);
        if (!current)
          throw new ApiError(401, "UNAUTHORIZED", "로그인이 필요합니다.");
        const parsed = storeInputSchema.parse(input);
        let platform = parsed.platform;
        let externalId = parsed.externalId;
        if (parsed.storeUrl) {
          let host: URL | null = null;
          try {
            host = new URL(
              parsed.storeUrl.includes("://")
                ? parsed.storeUrl
                : `https://${parsed.storeUrl}`,
            );
          } catch {
            host = null;
          }
          const name = host?.hostname.toLowerCase() ?? "";
          if (name.endsWith("smartstore.naver.com")) {
            platform ??= "smartstore";
            externalId ??= host!.pathname
              .split("/")
              .filter(Boolean)[0]
              ?.toLowerCase();
          } else if (name.endsWith(".cafe24.com")) {
            platform ??= "cafe24";
            externalId ??= name.split(".").at(-3);
          }
        }
        if (
          !platform ||
          !externalId ||
          !/^[a-z0-9][a-z0-9_-]{1,49}$/.test(externalId)
        )
          invalid(
            "주소로 스토어를 판별하지 못했습니다. 플랫폼과 스토어 ID를 입력해 주세요.",
          );
        const shopNo = parsed.shopNo ?? 1;
        // 서버와 같은 기준(uq_commerce_shop): 같은 계정 안에서만 중복을 막는다.
        if (
          state.shops.some(
            (shop) =>
              shop.ownerId === current.id &&
              shop.platform === platform &&
              shop.externalId === externalId &&
              shop.shopNo === shopNo,
          )
        )
          throw new ApiError(
            409,
            "COMMERCE_DUPLICATE",
            "이미 등록한 스토어입니다.",
          );
        const known = knownStores.find(
          (value) =>
            value.platform === platform && value.externalId === externalId,
        );
        const store: Store = {
          id: next(state),
          ownerId: current.id,
          platform: platform!,
          externalId: externalId!,
          shopNo,
          name: parsed.name ?? known?.name ?? externalId!,
          managerStatus: "not_requested",
          apiStatus: "not_connected",
          readVerifiedAt: null,
          writeVerifiedAt: null,
          automaticWritesEnabled: true,
          editingMode: "browser",
          fieldSupport: support(platform!, "browser"),
          browserRunner: "worker",
          browserSession: null,
          delegatedIdentity: null,
        };
        state.shops.push(store);
        return storeView(store);
      }, 700),
    manager: (id, status, identity) =>
      write((state) => {
        const store = shopOf(state, id);
        const current = ownerCheck(state, store);
        if (status !== "invited" && current.role !== "admin")
          throw new ApiError(
            403,
            "FORBIDDEN",
            "운영자만 권한을 확인할 수 있습니다.",
          );
        store.managerStatus = status;
        if (status === "verified") verifyStore(store, identity);
        else if (status === "revoked") {
          store.delegatedIdentity = null;
          store.browserSession = null;
        } else if (current.role !== "admin")
          // 판매자가 권한을 줬다고 알리면 잠시 뒤 운영자 확인을 마친 것으로 넘긴다.
          state.tasks.push({
            kind: "verify",
            shopId: store.id,
            at: after("verify"),
          });
        return storeView(store);
      }, 600),
    requestCatalog: (id) =>
      write((state) => {
        const store = shopOf(state, id);
        ownerCheck(state, store);
        if (store.managerStatus !== "verified")
          throw new ApiError(
            409,
            "COMMERCE_NOT_CONNECTED",
            "관리자 권한 확인이 필요합니다.",
          );
        const job = newJob(state, "catalog", store.id);
        state.tasks.push({
          kind: "catalog",
          jobId: job.id,
          shopId: store.id,
          at: after("catalog"),
        });
        return { kind: "job" as const, job };
      }, 300),
    catalog: (id) =>
      read((state) => {
        const store = shopOf(state, id);
        ownerCheck(state, store);
        const catalog = state.catalogs[store.id] ?? {
          items: [],
          collectedAt: null,
          truncated: false,
          scope: "platform" as const,
        };
        return {
          ...catalog,
          items: catalog.items.map((value) => ({
            ...value,
            importedProductId:
              state.entries.find(
                (entry) =>
                  entry.product.shopId === store.id &&
                  entry.product.externalId === value.productNo,
              )?.product.id ?? null,
          })),
        };
      }),
    authorize: (id) =>
      write((state) => {
        const store = shopOf(state, id);
        ownerCheck(state, store);
        store.apiStatus = "authorized";
        store.readVerifiedAt = iso();
        return { authorizationUrl: `/stores/${store.id}` };
      }, 1500),
    disconnect: (id) =>
      write((state) => {
        const store = shopOf(state, id);
        ownerCheck(state, store);
        store.managerStatus = "revoked";
        store.apiStatus = "revoked";
        store.browserSession = null;
        store.delegatedIdentity = null;
        state.tasks = state.tasks.filter(
          (task) => !("shopId" in task) || task.shopId !== store.id,
        );
        return storeView(store);
      }, 700),
    writes: (planId) =>
      read((state) =>
        state.entries.flatMap((entry) =>
          entry.writes.filter((value) => value.planId === planId),
        ),
      ),
    operatorShops: ({ page, query, managerStatus }) =>
      read((state) => {
        if (viewer(state)?.role !== "admin")
          throw new ApiError(403, "FORBIDDEN", "관리자만 볼 수 있습니다.");
        const items = state.shops
          .filter(
            (shop) =>
              (!managerStatus || shop.managerStatus === managerStatus) &&
              `${shop.name} ${shop.externalId} ${
                state.users.find((value) => value.id === shop.ownerId)?.email ??
                ""
              }`.includes(query),
          )
          .sort((a, b) => b.id - a.id)
          .map((shop) => {
            const plans = state.entries
              .filter((entry) => entry.product.shopId === shop.id)
              .flatMap((entry) => entry.plans);
            const count = (...statuses: Plan["status"][]) =>
              plans.filter((plan) => statuses.includes(plan.status)).length;
            return {
              ...storeView(shop),
              ownerEmail:
                state.users.find((value) => value.id === shop.ownerId)?.email ??
                "",
              work: {
                products: state.entries.filter(
                  (entry) => entry.product.shopId === shop.id,
                ).length,
                customerApproval: count("draft"),
                operatorExecute: count("approved"),
                manualEdit: count("manual_required"),
                checkResult: count(
                  "applying",
                  "uncertain",
                  "pending_reflection",
                ),
              },
            };
          });
        return {
          shops: items.slice((page - 1) * 20, page * 20),
          page,
          pageSize: 20,
          total: items.length,
          invited: state.shops.filter(
            (shop) => shop.managerStatus === "invited",
          ).length,
        };
      }),
    operatorTasks: () =>
      read((state) => {
        if (viewer(state)?.role !== "admin")
          throw new ApiError(403, "FORBIDDEN", "관리자만 볼 수 있습니다.");
        return state.entries.flatMap((entry) => {
          const store = shopOf(state, entry.product.shopId);
          return entry.plans
            .filter((plan) =>
              [
                "draft",
                "approved",
                "manual_required",
                "applying",
                "uncertain",
                "pending_reflection",
              ].includes(plan.status),
            )
            .map((plan) => ({
              planId: plan.id,
              status: plan.status,
              next:
                plan.status === "draft"
                  ? ("customer_approval" as const)
                  : plan.status === "approved"
                    ? ("execute" as const)
                    : plan.status === "manual_required"
                      ? ("manual_edit" as const)
                      : ("check_result" as const),
              customerApproved: plan.approval?.approvedBy === store.ownerId,
              approvedFields: plan.approval?.fields ?? [],
              productId: entry.product.id,
              productName: entry.product.name,
              productNo: entry.product.externalId,
              shopId: store.id,
              shopName: store.name,
              platform: store.platform,
              managerStatus: store.managerStatus,
              ownerEmail:
                state.users.find((value) => value.id === store.ownerId)
                  ?.email ?? "",
              approvedAt: plan.approvedAt,
            }));
        });
      }),
    measureSets: (productId) =>
      read((state) =>
        state.sets
          .filter((set) => set.productId === productId)
          .sort((a, b) => b.id - a.id),
      ),
    // 시연은 AI를 부르지 않는다. 상품별로 준비한 질문을 초안으로 돌려준다.
    draftMeasureSet: (productId) =>
      write((state) => {
        const entry = entryOf(state, productId);
        const content = Object.values(contents).find(
          (item) => item.name === entry.product.name,
        );
        return {
          name: "정비 전 자동 진단",
          queries: (content?.measure ?? []).map((query, index) => ({
            id: `A${String(index + 1).padStart(2, "0")}`,
            family: "general",
            question: query.question,
          })),
          targetNames: [entry.product.name],
          targetUrls: [],
        };
      }, 900),
    createMeasureSet: (productId, input) =>
      write((state) => {
        const entry = entryOf(state, productId);
        if (!input.queries.length)
          invalid("질문을 한 줄에 하나씩 입력해 주세요.");
        for (const query of input.queries)
          if (
            !/^[A-Za-z0-9_-]{1,20}$/.test(query.id) ||
            query.question.length < 5
          )
            invalid('질문은 "ID | 질문" 형식으로 입력해 주세요.');
        const set: MeasureSet = {
          id: next(state),
          productId,
          name: input.name,
          commonSuffix: "웹에서 제품을 찾아 3개까지 소개해줘.",
          queries: input.queries.map((query) => ({
            family: "general",
            ...query,
          })),
          targets: {
            names: input.targetNames?.length
              ? input.targetNames
              : [entry.product.name],
            urls: input.targetUrls ?? [],
          },
          createdAt: iso(),
        };
        state.sets.push(set);
        return set;
      }),
    measureRuns: (productId) =>
      read((state) =>
        state.runs
          .filter((run) => run.productId === productId)
          .sort((a, b) => b.id - a.id),
      ),
    runMeasure: (setId, input) =>
      write((state) => {
        if (viewer(state)?.role !== "admin")
          throw new ApiError(403, "FORBIDDEN", "운영자만 측정할 수 있습니다.");
        if (!/^[A-Za-z0-9_-]{1,20}$/.test(input.label))
          invalid("회차 이름은 영문·숫자로 입력해 주세요.");
        const set =
          state.sets.find((value) => value.id === setId) ?? notFound();
        return startRun(state, set, input);
      }),
    compareRuns: (before, after) =>
      read((state) => {
        const left = state.runs.find((run) => run.id === before) ?? notFound();
        const right = state.runs.find((run) => run.id === after) ?? notFound();
        if (
          left.setId !== right.setId ||
          left.condition.provider !== right.condition.provider ||
          left.condition.repeats !== right.condition.repeats
        )
          invalid("같은 질문 세트·측정 조건끼리만 비교합니다.");
        return {
          before: left,
          after: right,
          sameSnapshot: left.snapshotHash === right.snapshotHash,
          queries: left.summary.queries.map((row, index) => ({
            queryId: row.queryId,
            family: row.family,
            before: row,
            after: right.summary.queries[index],
            comparable:
              row.valid > 0 && (right.summary.queries[index]?.valid ?? 0) > 0,
          })),
          totals: { before: left.summary.totals, after: right.summary.totals },
        };
      }),
    products: (storeId, { page, query }) =>
      read((state) => {
        const store = shopOf(state, storeId);
        ownerCheck(state, store);
        const text = query.toLowerCase();
        const items = state.entries
          .filter(
            (entry) =>
              entry.product.shopId === storeId &&
              (entry.product.name.toLowerCase().includes(text) ||
                entry.product.externalId.includes(text)),
          )
          .sort((a, b) =>
            b.product.collectedAt.localeCompare(a.product.collectedAt),
          )
          .map((entry) => ({
            ...productView(state, entry),
            summary: summarize(state, entry),
          }));
        return {
          items: items.slice((page - 1) * 20, page * 20),
          page,
          pageSize: 20,
          total: items.length,
        };
      }),
    importProduct: (storeId, target) =>
      write((state) => {
        const store = shopOf(state, storeId);
        ownerCheck(state, store);
        if (store.managerStatus !== "verified")
          throw new ApiError(
            409,
            "COMMERCE_NOT_CONNECTED",
            "관리자 권한 확인이 필요합니다.",
          );
        let no: string | undefined;
        if ("externalId" in target) no = target.externalId;
        else {
          try {
            const url = new URL(
              target.productUrl.includes("://")
                ? target.productUrl
                : `https://${target.productUrl}`,
            );
            no =
              url.searchParams.get("product_no") ??
              url.pathname.match(/\/products?\/(?:[^/]+\/)?(\d+)/)?.[1];
          } catch {
            no = undefined;
          }
        }
        if (!no || !/^[1-9][0-9]{0,18}$/.test(no))
          invalid("상품번호나 상품 주소를 확인해 주세요.");
        const job = newJob(state, "collect", store.id);
        state.tasks.push({
          kind: "collect",
          jobId: job.id,
          shopId: store.id,
          no: no!,
          at: after("collect"),
        });
        return { kind: "job" as const, job };
      }, 350),
    job: (jobId) =>
      read((state) => {
        const job = jobOf(state, jobId) ?? notFound();
        ownerCheck(state, shopOf(state, job.shopId));
        return stageOf(state, job);
      }),
    manualSnapshot: (id, input) =>
      write((state) => {
        const store = shopOf(state, id);
        ownerCheck(state, store);
        const value = manualSnapshotSchema.parse(input);
        if (
          Object.keys(value.fields).some(
            (field) => !allowedFields[store.platform].includes(field as Field),
          )
        )
          invalid("지원하는 필드만 입력해 주세요.");
        const content =
          Object.entries(contents).find(
            ([, item]) => item.name === value.name.trim(),
          )?.[0] ?? null;
        return productView(
          state,
          addEntry(state, store, value, "seller_supplied", content),
        );
      }, 600),
    workspace: (storeId, productId) =>
      read((state) => {
        const entry = entryOf(state, productId);
        if (entry.product.shopId !== storeId) notFound();
        ownerCheck(state, shopOf(state, storeId));
        return workspace(state, entry);
      }),
    command: (storeId, productId, command) =>
      write(
        (state) => {
          const entry = entryOf(state, productId);
          if (entry.product.shopId !== storeId) notFound();
          const store = shopOf(state, storeId);
          const current = ownerCheck(state, store);
          validateCommand(workspace(state, entry), command, {
            isAdmin: current.role === "admin",
            userId: current.id,
          });
          execute(state, entry, store, command);
          return workspace(state, entry);
        },
        command.action === "prepare" ? 500 : 450,
      ),
  };
  function execute(state: State, entry: Entry, store: Store, command: Command) {
    const plan =
      "planId" in command
        ? entry.plans.find((value) => value.id === command.planId)
        : undefined;
    switch (command.action) {
      case "prepare": {
        const job = newJob(state, "prepare", store.id, entry.product.id);
        job.result = { stage: "research" };
        entry.prepareJobId = job.id;
        state.tasks.push({
          kind: "prepare",
          jobId: job.id,
          productId: entry.product.id,
          at: after("prepare"),
        });
        return;
      }
      case "research":
        research(entry);
        return;
      case "facts":
        entry.product.facts = [
          ...entry.product.facts.filter(
            (fact) => !command.facts.some((value) => value.key === fact.key),
          ),
          ...command.facts.map((fact) => ({
            key: fact.key,
            value: fact.value,
            identity: fact.identity,
            source_url: fact.sourceUrl,
            quote: fact.quote,
          })),
        ];
        return;
      case "answers":
        answer(entry, command.answers);
        return;
      case "generate":
        generate(state, entry, store, command);
        return;
      case "approve":
        approve(plan!, store, command.fields);
        plan!.approval!.editorConversionConfirmed =
          command.editorConversionConfirmed ?? false;
        // 판매자가 승인하면 잠시 뒤 운영자 확인을 거쳐 반영을 시작한다.
        if (viewer(state)?.role !== "admin")
          state.tasks.push({
            kind: "operator",
            step: "apply",
            productId: entry.product.id,
            planId: plan!.id,
            at: after("review"),
          });
        return;
      case "apply":
      case "rollback":
        startWrite(state, entry, store, plan!, command.action);
        return;
      case "verify":
        return;
      case "publication":
        plan!.publication = {
          pc_url: command.pcUrl,
          mobile_url: command.mobileUrl,
          pc_matches: command.pcMatches,
          mobile_matches: command.mobileMatches,
          note: command.note,
          checked_by: viewer(state)?.id ?? 2,
          checked_at: iso(),
          method: "operator_observation",
        };
        return;
      case "manual-result":
        plan!.status = "manual_recorded";
        plan!.appliedAt = iso();
        record(state, entry, plan!, "apply");
        return;
    }
  }

  // 로그인·가입. 실제 서버의 /api/auth와 같은 모양으로 답한다.
  const denied = () =>
    new ApiError(
      401,
      "INVALID_CREDENTIALS",
      "이메일 또는 비밀번호가 맞지 않습니다.",
    );
  const createUser = (
    state: State,
    email: string,
    password: string,
    provider: User["provider"],
  ) => {
    const value: VideoUser = {
      id: next(state),
      email,
      password,
      role: "owner",
      provider,
      hasStore: false,
      createdAt: iso(),
    };
    state.users.push(value);
    return value;
  };
  const auth: AuthApi = {
    me: async () => {
      const current = use((state) => user(state));
      if (!current)
        throw new ApiError(401, "UNAUTHORIZED", "로그인이 필요합니다.");
      return publicUser(current);
    },
    login: async (input) => {
      const value = loginSchema.parse(input);
      await sleep(600);
      const found = use((state) =>
        state.users.find(
          (item) =>
            !item.deleted &&
            item.email === value.email &&
            item.password === value.password,
        ),
      );
      if (!found) throw denied();
      writeSession(found.id);
      return { user: publicUser(found) };
    },
    logout: async () => {
      await sleep(200);
      writeSession(null);
      return undefined;
    },
    signup: async (input) => {
      const value = signupSchema.parse(input);
      await sleep(700);
      use((state) => {
        if (
          state.users.some(
            (item) => !item.deleted && item.email === value.email,
          )
        )
          throw new ApiError(409, "EMAIL_TAKEN", "이미 가입한 이메일입니다.");
        state.signup = { email: value.email, password: value.password };
      });
      return { mailTicket: "video-mail", email: value.email };
    },
    verify: async () => {
      await sleep(500);
      const created = use((state) => {
        if (!state.signup)
          throw new ApiError(
            400,
            "INVALID_TOKEN",
            "인증 링크가 만료됐습니다. 다시 가입해 주세요.",
          );
        const value = createUser(
          state,
          state.signup.email,
          state.signup.password,
          "email",
        );
        state.signup = null;
        return value;
      });
      writeSession(created.id);
      return { user: publicUser(created) };
    },
    resend: async () => {
      await sleep(400);
      return { mailTicket: "video-mail" };
    },
    mailStatus: async () => {
      await sleep(900);
      return { status: "sent" as const };
    },
    forgot: async () => {
      await sleep(600);
      return {};
    },
    reset: async (input) => {
      resetSchema.parse(input);
      await sleep(600);
      writeSession(null);
      return undefined;
    },
    pending: async () => {
      await sleep(200);
      const social = use((state) => state.social);
      if (!social)
        throw new ApiError(404, "NOT_FOUND", "진행 중인 소셜 가입이 없습니다.");
      return {
        provider: social.provider,
        email: social.email,
        needsEmail: !social.email,
      };
    },
    complete: async (input) => {
      await sleep(500);
      if (!input.agreeTerms || !input.agreePrivacy)
        throw new ApiError(422, "VALIDATION", "약관에 동의해 주세요.");
      const created = use((state) => {
        const social = state.social;
        if (!social)
          throw new ApiError(
            404,
            "NOT_FOUND",
            "진행 중인 소셜 가입이 없습니다.",
          );
        const email = (social.email ?? input.email ?? "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
          throw new ApiError(422, "VALIDATION", "이메일 형식을 확인해 주세요.");
        if (state.users.some((item) => !item.deleted && item.email === email))
          throw new ApiError(409, "EMAIL_TAKEN", "이미 가입한 이메일입니다.");
        state.social = null;
        return createUser(state, email, "", social.provider);
      });
      writeSession(created.id);
      return { next: "/home", user: publicUser(created) };
    },
  };
  const account: AccountApi = {
    get: async () => {
      await sleep(120);
      const current = use((state) => user(state));
      if (!current)
        throw new ApiError(401, "UNAUTHORIZED", "로그인이 필요합니다.");
      return {
        email: current.email,
        provider: current.provider,
        createdAt: current.createdAt,
        canChangePassword: current.provider === "email",
      };
    },
    changePassword: async (input) => {
      const value = passwordChangeSchema.parse(input);
      await sleep(600);
      use((state) => {
        const current = user(state);
        if (!current)
          throw new ApiError(401, "UNAUTHORIZED", "로그인이 필요합니다.");
        if (current.password !== value.currentPassword)
          throw new ApiError(
            400,
            "INVALID_PASSWORD",
            "지금 비밀번호가 맞지 않습니다.",
          );
        current.password = value.newPassword;
      });
      return undefined;
    },
    remove: async (confirmText) => {
      await sleep(700);
      if (confirmText !== deleteConfirmText)
        throw new ApiError(
          422,
          "VALIDATION",
          "확인 문구를 정확히 입력해 주세요.",
        );
      use((state) => {
        const current = user(state);
        if (!current)
          throw new ApiError(401, "UNAUTHORIZED", "로그인이 필요합니다.");
        current.deleted = true;
        const shops = state.shops
          .filter((shop) => shop.ownerId === current.id)
          .map((shop) => shop.id);
        state.shops = state.shops.filter((shop) => !shops.includes(shop.id));
        const products = state.entries
          .filter((entry) => shops.includes(entry.product.shopId))
          .map((entry) => entry.product.id);
        state.entries = state.entries.filter(
          (entry) => !products.includes(entry.product.id),
        );
        state.sets = state.sets.filter(
          (set) => !products.includes(set.productId),
        );
        state.runs = state.runs.filter(
          (run) => !products.includes(run.productId),
        );
      });
      writeSession(null);
      return undefined;
    },
  };
  // 소셜 로그인 시연. 실제 동의 화면 없이 돌아온다(서버의 가짜 외부 호출 모드와 같은 흐름).
  function social(provider: "google" | "kakao", intent: "login" | "signup") {
    if (intent === "login") {
      writeSession(1);
      return "/home";
    }
    use((state) => {
      state.social = {
        provider,
        email: provider === "google" ? "nurigyeol.shop@gmail.com" : null,
      };
    });
    return provider === "kakao" ? "/signup/kakao-email" : "/signup/terms";
  }
  // 자료가 바뀌면 알린다. 화면은 조회를 새로 받는다.
  // 다른 탭(예: 운영자 창)은 storage 이벤트로, 이 탭은 시간이 다 된 작업을 끝낼 때 알린다.
  function onChange(callback: () => void) {
    listeners.add(callback);
    const listener = (event: StorageEvent) => {
      if (event.key !== stateKey && event.key !== null) return;
      const state = parseState(event.newValue);
      if (state) schedule(state);
      callback();
    };
    window.addEventListener("storage", listener);
    return () => {
      listeners.delete(callback);
      window.removeEventListener("storage", listener);
    };
  }
  // 새로고침하면 진행 중이던 작업의 끝나는 시각을 다시 잡는다.
  if (!instant) {
    const saved = parseState(readRaw() ?? memory);
    if (saved) schedule(saved);
  }
  const storeAddress = (platform: Platform, id: string) =>
    platform === "smartstore"
      ? `https://smartstore.naver.com/${id}`
      : `https://${id}.cafe24.com`;
  // 화면이 미리 채우는 값. 영상 시연에서만 쓴다. 고르기만 하면 다음 단계로 간다.
  const hints = {
    publicUrl: publicProductUrl,
    measureExample,
    // 로그인 칸 자동 완성. 첫 계정(누리결 사장님)을 미리 채운다.
    accounts: videoAccounts.map(({ email, password, label }) => ({
      email,
      password,
      label,
    })),
    // 새 가입 시연 계정. 처음 상태로 되돌리지 않고 다시 찍어도 막히지 않게 아직 없는 이메일을 고른다.
    signup: () =>
      peek((state) => {
        const taken = new Set(
          state.users
            .filter((value) => !value.deleted)
            .map((value) => value.email),
        );
        const email =
          signupEmails.find((value) => !taken.has(value)) ??
          `hello${state.seq}@nurigyeol.kr`;
        return { email, password: "nuri2026!" };
      }),
    diagnosisUrl: publicProductUrl("cafe24", "nurigyeol", "24"),
    // 로그인한 계정이 아직 등록하지 않은 시연 스토어 주소. 아무도 등록하지 않은 스토어를 앞에 둔다.
    storeUrls: () =>
      peek((state) => {
        const me = user(state)?.id;
        const owners = (known: (typeof knownStores)[number]) =>
          state.shops.filter(
            (shop) =>
              shop.platform === known.platform &&
              shop.externalId === known.externalId,
          );
        return knownStores
          .filter((known) => !owners(known).some((shop) => shop.ownerId === me))
          .sort((a, b) => owners(a).length - owners(b).length)
          .map((known) => storeAddress(known.platform, known.externalId));
      }),
    // 이 스토어에서 아직 불러오지 않은 상품.
    products: (storeId: number) =>
      peek((state) => {
        const store = state.shops.find((shop) => shop.id === storeId);
        if (!store) return [];
        return catalogItems
          .filter(
            (item) =>
              item.platform === store.platform &&
              item.shop === store.externalId &&
              !state.entries.some(
                (entry) =>
                  entry.product.shopId === store.id &&
                  entry.product.externalId === item.no,
              ),
          )
          .map((item) => ({ no: item.no, name: contents[item.content].name }));
      }),
    // AI 질문의 예시 답변.
    answer: (productName: string, field: string) =>
      Object.values(contents).find((item) => item.name === productName)
        ?.answers[field as FactKey],
  };
  return {
    auth,
    account,
    gateway,
    social,
    onChange,
    reset: resetVideoDemo,
    hints,
  };
}
export type VideoBackend = ReturnType<typeof createVideoBackend>;
