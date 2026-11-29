import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Search } from "lucide-react";
import type { AdminJob, AuditEntry, Member, MemberDetail } from "../api/admin";
import { ApiError, messageOf } from "../api/client";
import {
  useAdminJobs,
  useAdminOverview,
  useAudit,
  useIsAdmin,
  useMember,
  useMemberAction,
  useMembers,
  type MemberAction,
} from "../app/admin";
import { useSession } from "../app/runtime";
import { jobMessage } from "../commerce/rules";
import { platformNames } from "../commerce/schemas";
import { PlatformMark } from "../ui/AppShell";
import { Button } from "../ui/Button";
import {
  Badge,
  EmptyState,
  Facts,
  Notice,
  Panel,
  type Tone,
} from "../ui/Display";
import { InlineForm, Select, TextField } from "../ui/Field";
import { Page, PageHeader, SectionTitle, Stack } from "../ui/Layout";
import { List, ListRow } from "../ui/List";
import { ConfirmDialog, LinkTabs } from "../ui/Overlay";
import { jobKinds, managerLabels, managerTones, when } from "../ui/labels";
import { QueryState, formValues } from "./common";
import styles from "./admin.module.css";

// 운영 관리의 하위 메뉴. 작업함(/operator)과 통합 관리 화면을 한 묶음으로 오간다.
// 좁은 화면에서는 탭 줄이 옆으로 넘친다. 지금 화면의 탭이 가려지지 않게 그 탭까지 옆으로 민다.
export function OperatorNav() {
  const box = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    const nav = box.current?.querySelector("nav");
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    nav.scrollLeft =
      active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [pathname]);
  return (
    <div ref={box} className={styles.navWrap}>
      <LinkTabs
        label="운영 관리 메뉴"
        items={[
          { key: "tasks", label: "작업함", to: "/operator", end: true },
          { key: "overview", label: "현황", to: "/operator/overview" },
          { key: "members", label: "회원", to: "/operator/members" },
          { key: "jobs", label: "작업 기록", to: "/operator/jobs" },
          { key: "audit", label: "감사 기록", to: "/operator/audit" },
        ]}
      />
    </div>
  );
}

function AdminPage({
  title,
  description,
  back,
  children,
}: {
  title: string;
  description?: string;
  back?: { to: string; label: string };
  children: ReactNode;
}) {
  const session = useSession();
  const admin = useIsAdmin();
  return (
    <Page>
      <PageHeader title={title} description={description} back={back}>
        {!back && <OperatorNav />}
      </PageHeader>
      <Stack>
        {session.data && !admin ? (
          <Notice tone="error">관리자 계정만 볼 수 있습니다.</Notice>
        ) : (
          children
        )}
      </Stack>
    </Page>
  );
}

const providerNames: Record<Member["providers"][number], string> = {
  email: "이메일",
  google: "Google",
  kakao: "카카오",
};
const roleNames: Record<Member["role"], string> = {
  owner: "일반 회원",
  admin: "관리자",
};
const jobStatusNames: Record<AdminJob["status"], string> = {
  queued: "대기",
  running: "실행 중",
  succeeded: "완료",
  failed: "실패",
};
const jobStatusTones: Record<AdminJob["status"], Tone> = {
  queued: "neutral",
  running: "blue",
  succeeded: "green",
  failed: "red",
};
const actionNames: Record<string, string> = {
  "admin.bootstrap": "설정 이메일로 관리자 지정",
  "admin.user_role": "역할 변경",
  "admin.user_unlock": "로그인 잠금 해제",
  "admin.user_sessions": "모든 기기에서 로그아웃",
  "account.delete": "회원 탈퇴",
  "commerce.register": "스토어 등록",
  "commerce.manager": "관리자 권한 상태 변경",
  "commerce.authorize": "API 연결",
  "commerce.disconnect": "스토어 연결 해제",
  "commerce.collect": "상품 불러오기",
  "commerce.facts": "상품 정보 저장",
  "commerce.plan": "정비안 생성",
  "commerce.approve": "정비안 승인",
  "commerce.write": "쇼핑몰 반영·되돌리기",
  "commerce.publication": "공개 페이지 확인 기록",
  "commerce.manual": "직접 수정 기록",
  "commerce.job": "작업 등록",
  "commerce.measure": "AI 노출 측정",
};
const actionGroups = [
  { value: "", label: "전체" },
  { value: "admin", label: "통합 관리" },
  { value: "commerce", label: "쇼핑몰" },
  { value: "account", label: "계정" },
];
const reasonText: Record<string, string> = {
  self: "내 계정은 계정 화면에서 관리합니다.",
  unverified: "이메일 인증을 마치지 않은 계정은 관리자로 지정할 수 없습니다.",
  configured_admin:
    "서버 설정(SEELO_ADMIN_EMAILS)에 있는 관리자입니다. 설정에서 먼저 빼야 역할을 거둘 수 있습니다.",
  last_admin: "마지막 관리자의 역할은 거둘 수 없습니다.",
};
function errorText(error: unknown) {
  if (error instanceof ApiError) {
    const reason = error.details.reason;
    if (typeof reason === "string" && reasonText[reason])
      return reasonText[reason];
  }
  return messageOf(error);
}
const positive = (value: string | null) => {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 1;
};
function Pager({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (total <= pageSize) return null;
  return (
    <div className={styles.pager}>
      <Button
        variant="secondary"
        size="sm"
        disabled={page === 1}
        onClick={() => onPage(page - 1)}
      >
        이전
      </Button>
      <span>
        {page} / {Math.ceil(total / pageSize)}
      </span>
      <Button
        variant="secondary"
        size="sm"
        disabled={page * pageSize >= total}
        onClick={() => onPage(page + 1)}
      >
        다음
      </Button>
    </div>
  );
}

// 현황: 숫자 하나가 다음 행동 하나로 이어진다. 0이면 눌러도 볼 것이 없으므로 링크를 걸지 않는다.
// 색은 0보다 클 때만 쓴다. problem(빨강)은 고장·잠김, todo(파랑)는 운영자가 처리할 일이다.
function Stat({
  label,
  value,
  to,
  tone,
}: {
  label: string;
  value: number;
  to?: string;
  tone?: "problem" | "todo";
}) {
  const body = (
    <>
      <span className={styles.statLabel}>{label}</span>
      <strong
        className={[styles.statValue, tone && value > 0 && styles[tone]]
          .filter(Boolean)
          .join(" ")}
      >
        {value.toLocaleString("ko-KR")}
      </strong>
    </>
  );
  return (
    <li>
      {to && value > 0 ? (
        <Link className={[styles.stat, styles.statLink].join(" ")} to={to}>
          {body}
        </Link>
      ) : (
        <div className={styles.stat}>{body}</div>
      )}
    </li>
  );
}
const onOff = (value: boolean) => (value ? "켜짐" : "꺼짐");
const setValue = (value: boolean) => (value ? "설정됨" : "설정 안 됨");

export function AdminOverviewPage() {
  const overview = useAdminOverview();
  const data = overview.data;
  return (
    <AdminPage title="서비스 현황">
      <QueryState
        pending={overview.isPending}
        error={overview.error}
        retry={overview.refetch}
        lines={3}
      />
      {data && (
        <>
          <SectionTitle>회원</SectionTitle>
          <ul className={styles.stats} aria-label="회원 현황">
            <Stat
              label="전체 회원"
              value={data.users.total}
              to="/operator/members"
            />
            <Stat label="최근 7일 가입" value={data.users.new7d} />
            <Stat label="최근 7일 접속" value={data.users.active7d} />
            <Stat
              label="인증 전"
              value={data.users.total - data.users.verified}
              to="/operator/members?state=unverified"
            />
            <Stat
              label="로그인 잠김"
              value={data.users.locked}
              to="/operator/members?state=locked"
              tone="problem"
            />
            <Stat
              label="관리자"
              value={data.users.admins}
              to="/operator/members?role=admin"
            />
          </ul>
          <SectionTitle>쇼핑몰</SectionTitle>
          <ul className={styles.stats} aria-label="쇼핑몰 현황">
            <Stat
              label="연결한 스토어"
              value={data.shops.total}
              to="/operator?tab=shops"
            />
            <Stat
              label="권한 확인 대기"
              value={data.shops.byManagerStatus.invited ?? 0}
              to="/operator?tab=delegation"
              tone="todo"
            />
            <Stat label="불러온 상품" value={data.products} />
            <Stat
              label="고객 승인 대기"
              value={data.plans.draft ?? 0}
              to="/operator?tab=customer_approval"
            />
            <Stat
              label="반영 대기"
              value={data.plans.approved ?? 0}
              to="/operator?tab=execute"
              tone="todo"
            />
            <Stat
              label="반영 완료"
              value={
                (data.plans.applied ?? 0) + (data.plans.manual_recorded ?? 0)
              }
            />
          </ul>
          <SectionTitle>작업</SectionTitle>
          <ul className={styles.stats} aria-label="작업 현황">
            <Stat
              label="대기"
              value={data.jobs.queued}
              to="/operator/jobs?status=queued"
            />
            <Stat
              label="실행 중"
              value={data.jobs.running}
              to="/operator/jobs?status=running"
            />
            <Stat
              label="최근 24시간 실패"
              value={data.jobs.failed24h}
              to="/operator/jobs?status=failed"
              tone="problem"
            />
          </ul>
          <Panel title="서버 설정" small>
            <Facts
              items={[
                ["실행 환경", data.settings.appEnv],
                [
                  "수정 방식",
                  data.settings.editMode === "browser"
                    ? "관리자 화면 자동화"
                    : "API",
                ],
                [
                  "쇼핑몰 자동 반영",
                  data.settings.writesEnabled
                    ? data.settings.writeTargetShops > 0
                      ? `켜짐 · 지정한 스토어 ${data.settings.writeTargetShops}곳만`
                      : "켜짐 · 모든 상품"
                    : "꺼짐",
                ],
                [
                  "브라우저 작업",
                  data.settings.browserRunner === "worker"
                    ? "서버 작업자"
                    : "요청 안에서 실행(로컬 검증)",
                ],
                [
                  "AI 실행 방식",
                  data.settings.aiBackend === "api" ? "API" : "PC Codex CLI",
                ],
                ["정비 AI 모델", setValue(data.settings.planModel)],
                [
                  "측정 AI 모델",
                  `ChatGPT ${setValue(data.settings.measureModels.openai)} · Gemini ${setValue(data.settings.measureModels.gemini)}`,
                ],
                ["웹 검색 자료 찾기", onOff(data.settings.webDiscovery)],
                [
                  "불러온 뒤 AI 정비 자동 시작",
                  onOff(data.settings.autoPrepare),
                ],
                [
                  "불러온 뒤 정비 전 측정 자동 실행",
                  onOff(data.settings.autoMeasure),
                ],
                [
                  "설정으로 지정한 관리자",
                  `${data.settings.configuredAdmins}명`,
                ],
              ]}
            />
            <p className={styles.note}>
              설정 값은 서버 환경 파일에서 바꿉니다. 비밀값은 이 화면에 표시하지
              않습니다.
            </p>
          </Panel>
        </>
      )}
    </AdminPage>
  );
}

// 목록 줄의 상태 배지는 하나만 둔다. 먼저 처리할 상태를 앞에 둔다.
function memberBadge(member: Member) {
  if (member.locked) return <Badge tone="red">잠김</Badge>;
  if (!member.verified) return <Badge tone="orange">인증 전</Badge>;
  if (member.role === "admin") return <Badge tone="blue">관리자</Badge>;
  return null;
}
export function AdminMembersPage() {
  const [params, setParams] = useSearchParams();
  const page = positive(params.get("page"));
  const query = (params.get("query") ?? "").slice(0, 200);
  const role =
    params.get("role") === "admin"
      ? "admin"
      : params.get("role") === "owner"
        ? "owner"
        : undefined;
  const stateParam = params.get("state");
  const state =
    stateParam === "locked" || stateParam === "unverified"
      ? stateParam
      : undefined;
  const members = useMembers({ page, query, role, state });
  const filter = role ?? state ?? "";
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    const next: Record<string, string> = {};
    const text = String(values.query ?? "").trim();
    if (text) next.query = text;
    const chosen = String(values.filter ?? "");
    if (chosen === "admin" || chosen === "owner") next.role = chosen;
    if (chosen === "locked" || chosen === "unverified") next.state = chosen;
    setParams(next);
  };
  return (
    <AdminPage title="회원">
      <Panel small>
        <form className={styles.search} onSubmit={search} role="search">
          <TextField
            key={query}
            label="이메일 검색"
            name="query"
            defaultValue={query}
            maxLength={200}
          />
          <Select key={filter} label="구분" name="filter" defaultValue={filter}>
            <option value="">전체</option>
            <option value="owner">일반 회원</option>
            <option value="admin">관리자</option>
            <option value="unverified">인증 전</option>
            <option value="locked">로그인 잠김</option>
          </Select>
          <InlineForm>
            <Button
              type="submit"
              size="lg"
              variant="secondary"
              icon={<Search aria-hidden="true" />}
            >
              조회
            </Button>
          </InlineForm>
        </form>
        <QueryState
          pending={members.isPending}
          error={members.error}
          retry={members.refetch}
          lines={3}
        />
        {members.data && (
          <>
            <p className={styles.count}>
              {members.data.total.toLocaleString("ko-KR")}명
            </p>
            {members.data.users.length === 0 ? (
              <EmptyState emoji="🔍" title="조건에 맞는 회원이 없어요" />
            ) : (
              <List label="회원 목록">
                {members.data.users.map((member) => (
                  <ListRow
                    key={member.id}
                    to={`/operator/members/${member.id}`}
                    media={
                      <span className={styles.avatar} aria-hidden="true">
                        {member.email[0]?.toUpperCase()}
                      </span>
                    }
                    title={member.email}
                    sub={[
                      member.providers.map((p) => providerNames[p]).join("·") ||
                        "로그인 방법 없음",
                      member.shops ? `스토어 ${member.shops}곳` : null,
                      member.lastSeenAt
                        ? `최근 접속 ${when(member.lastSeenAt)}`
                        : `가입 ${when(member.createdAt)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    meta={memberBadge(member)}
                  />
                ))}
              </List>
            )}
            <Pager
              page={page}
              pageSize={members.data.pageSize}
              total={members.data.total}
              onPage={(next) =>
                setParams({ ...Object.fromEntries(params), page: String(next) })
              }
            />
          </>
        )}
      </Panel>
    </AdminPage>
  );
}

type Pending =
  | { kind: "role"; role: Member["role"] }
  | { kind: "unlock" }
  | { kind: "revoke" }
  | null;
export function AdminMemberPage() {
  const { userId = "" } = useParams();
  const id = Number(userId);
  const member = useMember(id);
  const action = useMemberAction(id);
  const [pending, setPending] = useState<Pending>(null);
  const data = member.data;
  const run = () => {
    if (!pending) return;
    const input: MemberAction =
      pending.kind === "role"
        ? { action: "role", role: pending.role }
        : { action: pending.kind };
    action.mutate(input, { onSettled: () => setPending(null) });
  };
  return (
    <AdminPage
      title={data?.email ?? "회원"}
      back={{ to: "/operator/members", label: "회원" }}
    >
      <QueryState
        pending={member.isPending}
        error={member.error}
        retry={member.refetch}
        lines={4}
      />
      {data && (
        <>
          {action.error && (
            <Notice tone="error">{errorText(action.error)}</Notice>
          )}
          {action.isSuccess && !action.error && (
            <Notice tone="success">반영했습니다.</Notice>
          )}
          <Panel title="계정 정보" small>
            <Facts items={accountFacts(data)} />
          </Panel>
          <MemberActions
            member={data}
            busy={action.isPending}
            onPick={setPending}
          />
          <Panel title={`스토어 ${data.shops.length}곳`} small>
            {data.shops.length === 0 ? (
              <EmptyState emoji="🏪" title="연결한 스토어가 없어요" />
            ) : (
              <List label="회원의 스토어">
                {data.shops.map((shop) => (
                  <ListRow
                    key={shop.id}
                    to={`/stores/${shop.id}`}
                    media={
                      <PlatformMark platform={shop.platform} size="2.5rem" />
                    }
                    title={shop.name}
                    sub={`${platformNames[shop.platform]} ${shop.externalId} · 상품 ${shop.products}개`}
                    meta={
                      <Badge tone={managerTones[shop.managerStatus]}>
                        {managerLabels[shop.managerStatus]}
                      </Badge>
                    }
                  />
                ))}
              </List>
            )}
          </Panel>
          <Panel title="최근 기록" small>
            {data.history.length === 0 ? (
              <EmptyState emoji="🗂️" title="남은 기록이 없어요" />
            ) : (
              <AuditList entries={data.history} />
            )}
          </Panel>
          <ConfirmDialog
            open={pending !== null}
            title={confirmTitle(pending, data)}
            confirmLabel={confirmLabel(pending)}
            danger={pending?.kind !== "unlock"}
            busy={action.isPending}
            onConfirm={run}
            onClose={() => setPending(null)}
          >
            <p>{confirmBody(pending)}</p>
          </ConfirmDialog>
        </>
      )}
    </AdminPage>
  );
}
// 계정 정보는 다를 때만 줄을 더한다. 인증·약관을 마쳤고 잠기지 않았으면 그 줄을 쓰지 않는다.
function accountFacts(member: MemberDetail): [ReactNode, ReactNode][] {
  const rows: [ReactNode, ReactNode][] = [
    ["역할", roleNames[member.role]],
    [
      "로그인 방법",
      member.providers.map((p) => providerNames[p]).join(", ") || "없음",
    ],
    ["가입", when(member.createdAt)],
  ];
  if (!member.verifiedAt) rows.push(["가입 절차", "이메일 인증 전"]);
  else if (!member.termsAgreedAt) rows.push(["가입 절차", "약관 동의 전"]);
  rows.push([
    "최근 접속",
    member.sessions.lastSeenAt
      ? [
          when(member.sessions.lastSeenAt),
          member.sessions.active
            ? `기기 ${member.sessions.active}대 로그인 중`
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : "기록 없음",
  ]);
  if (member.lockedUntil)
    rows.push([
      "로그인 잠금",
      `${when(member.lockedUntil)}까지 · 연속 실패 ${member.failedLogins}회`,
    ]);
  return rows;
}
function confirmTitle(pending: Pending, member: MemberDetail) {
  if (!pending) return "";
  if (pending.kind === "role")
    return pending.role === "admin"
      ? `${member.email}을 관리자로 지정할까요?`
      : `${member.email}의 관리자 권한을 거둘까요?`;
  if (pending.kind === "unlock") return "로그인 잠금을 풀까요?";
  return "모든 기기에서 로그아웃시킬까요?";
}
function confirmLabel(pending: Pending) {
  if (!pending) return "확인";
  if (pending.kind === "role")
    return pending.role === "admin" ? "관리자로 지정" : "권한 거두기";
  return pending.kind === "unlock" ? "잠금 풀기" : "로그아웃";
}
function confirmBody(pending: Pending) {
  if (!pending) return null;
  if (pending.kind === "role")
    return pending.role === "admin"
      ? "관리자는 모든 고객의 스토어·상품과 회원 정보를 보고, 승인된 정비안을 반영할 수 있습니다."
      : "일반 회원으로 바뀌고 운영 관리 메뉴를 더 쓸 수 없습니다.";
  if (pending.kind === "unlock")
    return "연속 실패 횟수를 지우고 바로 다시 로그인할 수 있게 합니다.";
  return "계정과 데이터는 그대로 두고, 로그인한 모든 기기에서 다시 로그인하게 합니다.";
}
// 지금 할 수 있는 행동만 보여 준다. 내 계정과 설정 파일 지정 관리자는 이유만 알려 준다.
function MemberActions({
  member,
  busy,
  onPick,
}: {
  member: MemberDetail;
  busy: boolean;
  onPick: (pending: Pending) => void;
}) {
  if (member.isSelf)
    return (
      <Notice tone="info">
        내 계정입니다. 비밀번호와 탈퇴는 계정 화면에서 관리합니다.
      </Notice>
    );
  const roleButton =
    member.role === "admin" ? (
      member.configuredAdmin ? null : (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => onPick({ kind: "role", role: "owner" })}
        >
          관리자 권한 거두기
        </Button>
      )
    ) : member.verifiedAt ? (
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => onPick({ kind: "role", role: "admin" })}
      >
        관리자로 지정
      </Button>
    ) : null;
  return (
    <Panel title="계정 관리" small>
      {member.configuredAdmin && member.role === "admin" && (
        <p className={styles.note}>
          서버 설정으로 지정한 관리자입니다. 역할을 거두려면 서버 설정에서 먼저
          뺍니다.
        </p>
      )}
      <div className={styles.actions}>
        {member.lockedUntil && (
          <Button disabled={busy} onClick={() => onPick({ kind: "unlock" })}>
            로그인 잠금 풀기
          </Button>
        )}
        {roleButton}
        {member.sessions.active > 0 && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => onPick({ kind: "revoke" })}
          >
            모든 기기에서 로그아웃
          </Button>
        )}
      </div>
    </Panel>
  );
}

function detailText(entry: AuditEntry) {
  const detail = entry.detail;
  if (
    entry.action === "admin.user_role" &&
    typeof detail.from === "string" &&
    typeof detail.to === "string"
  )
    return `${roleNames[detail.from as Member["role"]] ?? detail.from} → ${roleNames[detail.to as Member["role"]] ?? detail.to}`;
  return Object.entries(detail)
    .filter(([, value]) =>
      ["string", "number", "boolean"].includes(typeof value),
    )
    .slice(0, 3)
    .map(([key, value]) => `${key} ${String(value)}`)
    .join(" · ");
}
function targetLink(entry: AuditEntry) {
  if (entry.targetId === null) return undefined;
  if (entry.targetType === "user") return `/operator/members/${entry.targetId}`;
  if (entry.targetType === "commerce_shop") return `/stores/${entry.targetId}`;
  return undefined;
}
function targetText(entry: AuditEntry) {
  if (entry.targetId === null) return entry.targetType;
  if (entry.targetType === "user") return `회원 #${entry.targetId}`;
  if (entry.targetType === "commerce_shop") return `스토어 #${entry.targetId}`;
  if (entry.targetType === "commerce_plan") return `정비안 #${entry.targetId}`;
  return `${entry.targetType} #${entry.targetId}`;
}
function AuditList({ entries }: { entries: AuditEntry[] }) {
  return (
    <List label="감사 기록">
      {entries.map((entry) => (
        <ListRow
          key={entry.id}
          to={targetLink(entry)}
          title={actionNames[entry.action] ?? entry.action}
          sub={[
            entry.actorEmail ?? "시스템",
            targetText(entry),
            detailText(entry),
            when(entry.createdAt),
          ]
            .filter(Boolean)
            .join(" · ")}
        />
      ))}
    </List>
  );
}

export function AdminJobsPage() {
  const [params, setParams] = useSearchParams();
  const page = positive(params.get("page"));
  const statusParam = params.get("status");
  const status =
    statusParam && statusParam in jobStatusNames
      ? (statusParam as AdminJob["status"])
      : undefined;
  const kindParam = params.get("kind");
  const kind =
    kindParam && kindParam in jobKinds
      ? (kindParam as AdminJob["kind"])
      : undefined;
  const jobs = useAdminJobs({ page, status, kind });
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    const next: Record<string, string> = {};
    if (values.status) next.status = String(values.status);
    if (values.kind) next.kind = String(values.kind);
    setParams(next);
  };
  return (
    <AdminPage title="작업 기록">
      <Panel small>
        <form className={styles.search} onSubmit={search} role="search">
          <Select
            key={status ?? "all"}
            label="상태"
            name="status"
            defaultValue={status ?? ""}
          >
            <option value="">전체</option>
            {Object.entries(jobStatusNames).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
          <Select
            key={kind ?? "all"}
            label="종류"
            name="kind"
            defaultValue={kind ?? ""}
          >
            <option value="">전체</option>
            {Object.entries(jobKinds).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
          <InlineForm>
            <Button
              type="submit"
              size="lg"
              variant="secondary"
              icon={<Search aria-hidden="true" />}
            >
              조회
            </Button>
          </InlineForm>
        </form>
        <QueryState
          pending={jobs.isPending}
          error={jobs.error}
          retry={jobs.refetch}
          lines={3}
        />
        {jobs.data && (
          <>
            {jobs.data.jobs.length === 0 ? (
              <EmptyState emoji="✅" title="조건에 맞는 작업이 없어요" />
            ) : (
              <List label="작업 기록">
                {jobs.data.jobs.map((job) => (
                  <ListRow
                    key={job.id}
                    to={
                      job.productId
                        ? `/stores/${job.shopId}/products/${job.productId}`
                        : `/stores/${job.shopId}`
                    }
                    media={
                      <PlatformMark platform={job.platform} size="2.5rem" />
                    }
                    title={`${jobKinds[job.kind]} · ${job.shopName}`}
                    sub={[
                      job.ownerEmail,
                      when(job.finishedAt ?? job.startedAt ?? job.createdAt),
                      job.status === "failed"
                        ? jobMessage(job.errorCode)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    meta={
                      <Badge tone={jobStatusTones[job.status]}>
                        {jobStatusNames[job.status]}
                      </Badge>
                    }
                  />
                ))}
              </List>
            )}
            <Pager
              page={page}
              pageSize={jobs.data.pageSize}
              total={jobs.data.total}
              onPage={(next) =>
                setParams({ ...Object.fromEntries(params), page: String(next) })
              }
            />
          </>
        )}
      </Panel>
    </AdminPage>
  );
}

export function AdminAuditPage() {
  const [params, setParams] = useSearchParams();
  const page = positive(params.get("page"));
  const actionParam = params.get("action") ?? "";
  const action = actionGroups.some((group) => group.value === actionParam)
    ? actionParam
    : "";
  const actor = (params.get("actor") ?? "").slice(0, 200);
  const audit = useAudit({ page, action: action || undefined, actor });
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    const next: Record<string, string> = {};
    if (values.action) next.action = String(values.action);
    const text = String(values.actor ?? "").trim();
    if (text) next.actor = text;
    setParams(next);
  };
  return (
    <AdminPage
      title="감사 기록"
      description="계정·스토어·정비안에 한 일을 누가 언제 했는지 남깁니다."
    >
      <Panel small>
        <form className={styles.search} onSubmit={search} role="search">
          <TextField
            key={actor}
            label="한 사람 이메일"
            name="actor"
            defaultValue={actor}
            maxLength={200}
          />
          <Select key={action} label="분류" name="action" defaultValue={action}>
            {actionGroups.map((group) => (
              <option key={group.value} value={group.value}>
                {group.label}
              </option>
            ))}
          </Select>
          <InlineForm>
            <Button
              type="submit"
              size="lg"
              variant="secondary"
              icon={<Search aria-hidden="true" />}
            >
              조회
            </Button>
          </InlineForm>
        </form>
        <QueryState
          pending={audit.isPending}
          error={audit.error}
          retry={audit.refetch}
          lines={4}
        />
        {audit.data && (
          <>
            {audit.data.entries.length === 0 ? (
              <EmptyState emoji="🗂️" title="조건에 맞는 기록이 없어요" />
            ) : (
              <AuditList entries={audit.data.entries} />
            )}
            <Pager
              page={page}
              pageSize={audit.data.pageSize}
              total={audit.data.total}
              onPage={(next) =>
                setParams({ ...Object.fromEntries(params), page: String(next) })
              }
            />
          </>
        )}
      </Panel>
    </AdminPage>
  );
}
