import { ApiError } from "../api/client";
import {
  factInputSchema,
  generateSchema,
  publicUrl,
  type Command,
  type Field,
  type Plan,
  type Workspace,
} from "./schemas";
const reject = (message: string): never => {
  throw new ApiError(409, "INVALID_STATE", message);
};
export function selectableFields(workspace: Workspace): Field[] {
  const { automatic, manual } = workspace.product.fieldSupport;
  return [...automatic, ...manual];
}
export function latestPlan(workspace: Workspace): Plan | undefined {
  return workspace.plans.reduce<Plan | undefined>(
    (latest, plan) => (!latest || latest.id < plan.id ? plan : latest),
    undefined,
  );
}
// 저장 중이거나 관리 화면 작업이 대기·실행 중이면 새 명령을 막고 상태를 다시 조회한다.
export function isRunning(workspace: Workspace): boolean {
  const prepare = workspace.product.prepareJob;
  if (
    prepare &&
    ["queued", "running"].includes(prepare.status) &&
    !prepare.stale
  )
    return true;
  return workspace.plans.some(
    (plan) =>
      plan.status === "applying" ||
      Boolean(
        plan.job &&
        ["queued", "running"].includes(plan.job.status) &&
        !plan.job.stale,
      ),
  );
}
export const jobErrors: Record<string, string> = {
  login_required:
    "담당자 로그인이 풀렸어요. 운영자가 다시 로그인한 뒤 실행해 주세요.",
  captcha: "보안 문자를 입력해야 해요. 운영자가 직접 풀어 주세요.",
  security_check: "쇼핑몰 보안 확인이 필요해요. 운영자가 직접 풀어 주세요.",
  shop_identity_mismatch: "다른 스토어의 관리 화면이 열려서 저장하지 않았어요.",
  shop_not_delegated: "위임 목록에 이 스토어가 없어요.",
  shop_selection_ambiguous:
    "위임 목록에 같은 이름의 스토어가 여러 개라 고르지 않았어요.",
  product_identity_mismatch: "열린 상품이 요청한 상품과 달라요.",
  browser_source_changed:
    "승인한 뒤 관리 화면의 상품이 바뀌었어요. 상품을 다시 불러와 주세요.",
  commerce_source_changed:
    "승인한 뒤 상품이 바뀌었어요. 상품을 다시 불러와 주세요.",
  protected_field_changed: "가격이나 재고가 바뀌어서 저장하지 않았어요.",
  unexpected_screen: "평소와 다른 관리 화면이라 멈췄어요.",
  selectors_missing: "이 화면을 다룰 설정이 아직 없어요.",
  stalled:
    "작업이 너무 오래 걸려서 멈췄어요. 저장됐는지는 반영 결과를 다시 확인해 주세요.",
  disconnected: "연결을 해제해서 실행하지 않았어요.",
  manager_verification_required: "관리자 권한 확인이 먼저 필요해요.",
  internal_error: "작업 중 문제가 생겼어요. 운영자가 확인할게요.",
  commerce_ai_unavailable: "AI 연결·모델 설정을 확인해 주세요.",
  unverifiable_extraction:
    "AI가 자료에 없는 내용을 만들어서 저장하지 않았어요.",
  active_plan: "승인했거나 저장 중인 정비안이 있어서 새로 만들지 않았어요.",
  no_automatic_fields:
    "지금 수정 방식으로는 자동으로 저장할 수 있는 항목이 없어요.",
  browser_read_failed:
    "관리 화면에서 상품을 읽지 못했어요. 상품번호를 확인해 주세요.",
};
export function jobMessage(code: string | null | undefined): string {
  return code ? (jobErrors[code] ?? `작업 실패: ${code}`) : "";
}
export function planById(
  workspace: Workspace,
  planId: number | undefined,
): Plan | undefined {
  return planId === undefined
    ? latestPlan(workspace)
    : workspace.plans.find((plan) => plan.id === planId);
}
export const verifiableStatuses: Plan["status"][] = [
  "applying",
  "pending_reflection",
  "uncertain",
  "applied",
  "rolled_back",
];
export function editingLabel(workspace: Workspace): string {
  return workspace.product.fieldSupport.mode === "browser"
    ? "관리 화면"
    : "API";
}
export function publicationComplete(plan: Plan): boolean {
  return Boolean(
    plan.publication.pc_matches &&
    plan.publication.mobile_matches &&
    plan.publication.checked_at,
  );
}
export function approvedChanges(plan: Plan) {
  return plan.changes.filter((change) =>
    (plan.approval?.fields ?? []).includes(change.field),
  );
}
export function validChanges(
  workspace: Workspace,
  plan: Plan,
  fields: Field[] = plan.changes.map((change) => change.field),
): boolean {
  return (
    plan.snapshotHash === workspace.product.snapshotHash &&
    fields.length > 0 &&
    new Set(fields).size === fields.length &&
    fields.every((field) =>
      plan.changes.some((change) => change.field === field),
    ) &&
    plan.changes
      .filter((change) => fields.includes(change.field))
      .every(
        (change) =>
          (change.method === "manual"
            ? selectableFields(workspace).includes(change.field)
            : workspace.product.fieldSupport.automatic.includes(
                change.field,
              )) &&
          change.before === (workspace.product.fields[change.field] ?? "") &&
          change.before !== change.proposed &&
          change.evidence.length > 0 &&
          change.evidence.every(
            (fact) =>
              fact.identity.trim() === workspace.product.identity.trim() &&
              fact.quote.includes(fact.value) &&
              (fact.source === "owner_answer" ||
                (fact.source_url !== null &&
                  publicUrl.safeParse(fact.source_url).success)),
          ),
      )
  );
}
export function stageOf(workspace: Workspace): string {
  const plan = latestPlan(workspace);
  if (!plan) return "원본 수집 완료 · 근거 수집·정비안 생성 대기";
  const labels: Record<Plan["status"], string> = {
    draft: "정비안 승인 대기",
    approved: "승인 완료 · 적용 대기",
    no_changes: "변경 없음 · 보완·보류 확인",
    applying: "저장 중 · 상태 조회 필요",
    applied: publicationComplete(plan)
      ? `저장·${editingLabel(workspace)} 재조회·PC·모바일 확인 완료`
      : `저장·${editingLabel(workspace)} 재조회 완료 · 공개 반영 미확인`,
    pending_reflection: "저장 후 재조회 값 불일치 · 확인 필요",
    uncertain: "저장 결과 미확인 · 재전송 없이 조회 필요",
    conflict: "원본 변경 충돌 · 다시 수집 필요",
    rejected: "저장 요청 실패",
    manual_required: "관리자 수동 편집 필요",
    manual_recorded: publicationComplete(plan)
      ? "수동 편집 기록·PC·모바일 확인 완료"
      : "수동 편집 기록됨 · 공개 반영 미확인",
    rolled_back: publicationComplete(plan)
      ? "원본 값 복구·공개 반영 확인 완료"
      : "원본 값 복구됨 · 공개 반영 미확인",
    superseded: "새 정비안으로 대체됨",
  };
  return labels[plan.status];
}
export type Viewer = { isAdmin: boolean; userId?: number };
// 고객(스토어 소유자)이 정비안을 승인한다. 운영자는 고객이 승인한 정비안만 실행한다.
export function isOwner(workspace: Workspace, viewer: Viewer): boolean {
  return (
    viewer.userId === undefined || viewer.userId === workspace.store.ownerId
  );
}
export function customerApproved(workspace: Workspace, plan: Plan): boolean {
  return plan.approval?.approvedBy === workspace.store.ownerId;
}
export function validateCommand(
  workspace: Workspace,
  command: Command,
  viewerOrAdmin: Viewer | boolean = false,
): void {
  const viewer: Viewer =
    typeof viewerOrAdmin === "boolean"
      ? { isAdmin: viewerOrAdmin }
      : viewerOrAdmin;
  const { product } = workspace;
  const plan = latestPlan(workspace);
  if (isRunning(workspace) && command.action !== "verify")
    reject("저장하는 중이에요. 최신 상태를 먼저 확인해 주세요.");
  // 자료 보완·정비안 생성·승인은 고객 계정에서 한다. 서버도 같은 소유자 검사를 한다.
  if (
    ["research", "facts", "answers", "generate", "prepare"].includes(
      command.action,
    ) &&
    !isOwner(workspace, viewer)
  )
    reject("고객 계정에서 하는 단계예요.");
  if (command.action === "prepare") {
    if (command.sourceUrls.length > 3)
      reject("추가 자료 주소는 3개까지 입력해 주세요.");
    command.sourceUrls.forEach((url) => publicUrl.parse(url));
    if (
      workspace.plans.some((plan) =>
        ["approved", "applying", "pending_reflection", "uncertain"].includes(
          plan.status,
        ),
      )
    )
      reject("진행 중인 정비안이 있어요.");
    return;
  }
  if (command.action === "research") {
    if (command.sourceUrls.length > 3)
      reject("추가 자료 주소는 3개까지 입력해 주세요.");
    command.sourceUrls.forEach((url) => publicUrl.parse(url));
    return;
  }
  if (command.action === "facts") {
    if (!command.facts.length || command.facts.length > 30)
      reject("근거는 1~30개를 입력해 주세요.");
    for (const fact of command.facts) {
      factInputSchema.parse(fact);
      if (fact.identity.trim() !== product.identity.trim())
        reject("같은 상품·모델·옵션의 근거가 필요해요.");
    }
    return;
  }
  if (command.action === "answers") {
    const entries = Object.entries(command.answers);
    if (
      !plan ||
      entries.length < 1 ||
      entries.length > 3 ||
      entries.some(
        ([key, value]) =>
          !value?.trim() ||
          value.length > 1000 ||
          !plan.questions.some((question) => question.field === key),
      )
    )
      reject("현재 질문의 답변을 확인해 주세요.");
    return;
  }
  if (command.action === "generate") {
    generateSchema.parse(command);
    const selectable = selectableFields(workspace);
    if (command.fields.some((field) => !selectable.includes(field)))
      reject("현재 수정 방식에서 지원하는 항목만 선택해 주세요.");
    if (
      workspace.plans.some((plan) =>
        ["approved", "applying", "pending_reflection", "uncertain"].includes(
          plan.status,
        ),
      )
    )
      reject("진행 중인 정비안이 있어요.");
    return;
  }
  // 승인은 최신 정비안만 받는다. 저장 확인·복구·기록은 이력에서 고른 정비안도 대상으로 한다.
  const target = planById(workspace, command.planId);
  if (!target || (command.action === "approve" && target.id !== plan?.id))
    reject("현재 정비안을 다시 조회해 주세요.");
  return validatePlanCommand(workspace, target!, command, viewer);
}
function validatePlanCommand(
  workspace: Workspace,
  plan: Plan,
  command: Exclude<
    Command,
    { action: "research" | "facts" | "answers" | "generate" | "prepare" }
  >,
  viewer: Viewer,
): void {
  const { store, product } = workspace;
  const isAdmin = viewer.isAdmin;
  if (command.action === "approve" && !isOwner(workspace, viewer))
    reject("정비안은 스토어 주인만 승인할 수 있어요.");
  if (
    (command.action === "apply" || command.action === "rollback") &&
    !isOwner(workspace, viewer) &&
    (!isAdmin || !customerApproved(workspace, plan))
  )
    reject("고객이 승인한 정비안만 반영할 수 있어요.");
  if (command.action === "approve") {
    const fields = command.fields ?? plan.changes.map((change) => change.field);
    if (
      plan.status !== "draft" ||
      command.snapshotHash !== product.snapshotHash ||
      !validChanges(workspace, plan, fields)
    )
      reject("원본·근거·변경 범위를 다시 확인해 주세요.");
    if (
      store.platform === "smartstore" &&
      plan.changes.some(
        (change) =>
          fields.includes(change.field) &&
          change.field === "description" &&
          change.method === "api",
      ) &&
      !command.editorConversionConfirmed
    )
      reject("상세설명의 HTML 전환을 별도로 확인해 주세요.");
    return;
  }
  if (command.action === "publication") {
    if (
      !isAdmin ||
      !["applied", "manual_recorded", "rolled_back"].includes(plan.status)
    )
      reject("공개 페이지 확인은 운영자가 반영을 마친 뒤 기록해요.");
    publicUrl.parse(command.pcUrl);
    publicUrl.parse(command.mobileUrl);
    if (!command.note.trim()) reject("확인 기록을 입력해 주세요.");
    return;
  }
  if (command.action === "manual-result") {
    const expected = Object.fromEntries(
      approvedChanges(plan).map((change) => [change.field, change.proposed]),
    );
    if (
      !isAdmin ||
      store.managerStatus !== "verified" ||
      !Object.keys(expected).length ||
      !["approved", "manual_required"].includes(plan.status) ||
      !command.note.trim() ||
      Object.keys(expected).length !== Object.keys(command.values).length ||
      Object.entries(expected).some(
        ([key, value]) => command.values[key] !== value,
      )
    )
      reject("관리 권한과 승인한 값의 수동 편집 결과를 확인해 주세요.");
    return;
  }
  if (command.action === "verify") {
    if (!verifiableStatuses.includes(plan.status))
      reject("저장한 기록이 있어야 해요.");
    return;
  }
  if (command.action === "rollback") {
    if (!command.confirmed || plan.status !== "applied")
      reject("저장이 확인된 변경만 되돌릴 수 있어요.");
  } else {
    if (plan.status !== "approved") reject("정비안 승인이 먼저 필요해요.");
    if (approvedChanges(plan).some((change) => change.method === "manual"))
      return;
  }
  if (!approvedChanges(plan).length)
    reject("승인한 항목 목록을 확인하지 못했어요.");
  if (!store.automaticWritesEnabled)
    reject("서버에서 자동 수정이 꺼져 있어요.");
  if (product.automaticWritesEnabled === false)
    reject("이 상품은 자동 수정 대상이 아니에요.");
  if (product.snapshotSource === "browser") {
    if (store.managerStatus !== "verified")
      reject("관리자 권한 확인이 먼저 필요해요.");
  } else if (product.fieldSupport.mode === "browser") {
    reject("관리 화면에서 불러온 상품이 필요해요.");
  } else if (
    !["authorized", "read_verified", "write_verified"].includes(
      store.apiStatus,
    ) ||
    product.snapshotSource !== "api"
  ) {
    reject("API 연결과 관리 화면에서 불러온 상품이 필요해요.");
  }
}
