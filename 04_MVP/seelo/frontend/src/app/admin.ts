import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import type {
  AuditSearch,
  JobSearch,
  Member,
  MemberSearch,
} from "../api/admin";
import { useRuntime, useSession } from "./runtime";

// 통합 관리 조회. 관리자 계정일 때만 서버에 묻는다. 로그아웃하면 다른 조회와 함께 지워진다.
const adminKeys = {
  overview: ["admin", "overview"] as const,
  members: (search: MemberSearch) => ["admin", "members", search] as const,
  member: (id: number) => ["admin", "member", id] as const,
  jobs: (search: JobSearch) => ["admin", "jobs", search] as const,
  audit: (search: AuditSearch) => ["admin", "audit", search] as const,
};
export function useIsAdmin() {
  const session = useSession();
  return session.data?.role === "admin";
}
export function useAdminOverview() {
  const { admin } = useRuntime();
  return useQuery({
    queryKey: adminKeys.overview,
    queryFn: ({ signal }) => admin.overview(signal),
    enabled: useIsAdmin(),
  });
}
export function useMembers(search: MemberSearch) {
  const { admin } = useRuntime();
  return useQuery({
    queryKey: adminKeys.members(search),
    queryFn: ({ signal }) => admin.members(search, signal),
    enabled: useIsAdmin(),
    placeholderData: keepPreviousData,
  });
}
export function useMember(id: number) {
  const { admin } = useRuntime();
  return useQuery({
    queryKey: adminKeys.member(id),
    queryFn: ({ signal }) => admin.member(id, signal),
    enabled: useIsAdmin() && Number.isSafeInteger(id) && id > 0,
  });
}
export function useAdminJobs(search: JobSearch) {
  const { admin } = useRuntime();
  return useQuery({
    queryKey: adminKeys.jobs(search),
    queryFn: ({ signal }) => admin.jobs(search, signal),
    enabled: useIsAdmin(),
    placeholderData: keepPreviousData,
  });
}
export function useAudit(search: AuditSearch) {
  const { admin } = useRuntime();
  return useQuery({
    queryKey: adminKeys.audit(search),
    queryFn: ({ signal }) => admin.audit(search, signal),
    enabled: useIsAdmin(),
    placeholderData: keepPreviousData,
  });
}
export type MemberAction =
  | { action: "role"; role: Member["role"] }
  | { action: "unlock" }
  | { action: "revoke" };
// 회원 계정 관리. 결과로 받은 상세를 바로 넣고, 목록·현황·감사 기록은 다시 읽는다.
export function useMemberAction(id: number) {
  const runtime = useRuntime();
  return useMutation({
    mutationFn: (input: MemberAction) =>
      input.action === "role"
        ? runtime.admin.setRole(id, input.role)
        : input.action === "unlock"
          ? runtime.admin.unlock(id)
          : runtime.admin.revokeSessions(id),
    onSuccess: (detail) => {
      runtime.queryClient.setQueryData(adminKeys.member(id), detail);
      void runtime.queryClient.invalidateQueries({
        predicate: (query) =>
          query.queryKey[0] === "admin" && query.queryKey[1] !== "member",
      });
    },
  });
}
