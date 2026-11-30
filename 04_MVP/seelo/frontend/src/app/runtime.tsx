import { createContext, useContext, type ReactNode } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import { ApiClient, ApiError } from "../api/client";
import { createAuthApi, type User } from "../api/auth";
import {
  createAccountApi,
  passwordChangeSchema,
  type AccountApi,
} from "../api/account";
import { createAdminApi, createDemoAdminApi } from "../api/admin";
import { createGeoCheckApi, demoGeoCheckApi } from "../api/geoCheck";
import { createDemoGateway } from "../commerce/demo-gateway";
import { createHttpGateway } from "../commerce/http-gateway";
import type { VideoBackend } from "../commerce/video-gateway";

export const sessionKey = ["session"] as const;
const isCommerce = (query: { queryKey: readonly unknown[] }) =>
  query.queryKey[0] !== "session";
// api: 실제 서버, demo: 메모리 시연(시연 띠로 화면 전환), video: 영상 촬영용 시연(가짜 로그인·저장 유지).
export type RuntimeMode = "api" | "demo" | "video";
// video 모드는 시연 자료(video-gateway)를 따로 불러와 넘긴다. 실제 서비스 번들에 시연 자료를 넣지 않는다.
// tour: 실제 서비스에서 '둘러보기'를 누른 방문자. demo 모드와 같은 메모리 자료를 쓰고 시연 띠에 끝내기를 둔다.
export function createRuntime(
  mode: RuntimeMode,
  videoBackend: VideoBackend | null = null,
  options: { tour?: boolean } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        retry: (count, error) =>
          count < 1 &&
          error instanceof ApiError &&
          (error.status === 0 || error.status >= 500),
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  });
  const clearCommerce = async () => {
    await queryClient.cancelQueries({ predicate: isCommerce });
    queryClient.removeQueries({ predicate: isCommerce });
  };
  const client = new ApiClient({
    onUnauthorized: () => {
      void clearCommerce();
      queryClient.setQueryData(sessionKey, null);
    },
  });
  if (mode === "video" && !videoBackend)
    throw new Error("video 모드에는 시연 자료가 필요합니다.");
  const video = mode === "video" ? videoBackend : null;
  // 영상 시연은 다른 창(사장님·운영자)에서 바꾼 자료를 바로 반영한다.
  video?.onChange(() => {
    void queryClient.invalidateQueries({ predicate: isCommerce });
  });
  return {
    mode,
    tour: mode === "demo" && Boolean(options.tour),
    queryClient,
    auth: video?.auth ?? createAuthApi(client),
    account:
      mode === "demo"
        ? demoAccountApi()
        : (video?.account ?? createAccountApi(client)),
    // 통합 관리. 시연·영상 모드는 메모리 자료로 화면만 보여 준다.
    admin: mode === "api" ? createAdminApi(client) : createDemoAdminApi(),
    // 시연·영상 모드는 서버 없이 고정 진단 결과를 보여 준다.
    geoCheck: mode === "api" ? createGeoCheckApi(client) : demoGeoCheckApi(),
    gateway:
      mode === "demo"
        ? createDemoGateway(() =>
            queryClient.getQueryData<User | null>(sessionKey),
          )
        : (video?.gateway ?? createHttpGateway(client)),
    // 진행 중 작업을 다시 조회하는 간격(ms). 영상 시연은 몇 초 만에 끝나므로 더 자주 본다.
    poll: video ? { work: 1000, measure: 1500 } : { work: 3000, measure: 5000 },
    video,
    clearCommerce,
  };
}
// 시연 모드는 계정을 바꾸지 않는다. 화면 흐름만 확인한다.
function demoAccountApi(): AccountApi {
  return {
    get: async () => ({
      email: "demo@example.com",
      provider: "email",
      createdAt: new Date().toISOString(),
      canChangePassword: true,
    }),
    changePassword: async (input) => {
      passwordChangeSchema.parse(input);
    },
    remove: async () => {
      throw new ApiError(409, "DEMO_ONLY", "둘러보기에서는 탈퇴할 수 없어요.");
    },
  };
}
export type Runtime = ReturnType<typeof createRuntime>;
const RuntimeContext = createContext<Runtime | null>(null);
export function RuntimeProvider({
  runtime,
  children,
}: {
  runtime: Runtime;
  children: ReactNode;
}) {
  return (
    <RuntimeContext.Provider value={runtime}>
      <QueryClientProvider client={runtime.queryClient}>
        {children}
      </QueryClientProvider>
    </RuntimeContext.Provider>
  );
}
export function useRuntime(): Runtime {
  const runtime = useContext(RuntimeContext);
  if (!runtime) throw new Error("실행 환경이 필요합니다.");
  return runtime;
}
// 시연 계정은 둘이다. 사장님은 시연 스토어를 모두 가진 판매자, 운영자는 스토어가 없는 seelo 직원이다.
// 실제 서비스처럼 두 화면을 나눠 보여 주려고 한 계정에 두 역할을 겹치지 않는다.
export const demoUsers = {
  seller: {
    id: 0,
    email: "demo@example.com",
    role: "owner",
    provider: "email",
    hasStore: true,
  },
  operator: {
    id: 900,
    email: "operator@example.com",
    role: "admin",
    provider: "email",
    hasStore: false,
  },
} satisfies Record<string, User>;
export type DemoPersona = keyof typeof demoUsers;
// 시연 중 주소를 직접 열어도 고른 화면을 유지한다. 저장소를 못 쓰면 사장님 화면으로 시작한다.
const personaKey = "seelo-demo-persona";
function storedPersona(): DemoPersona {
  try {
    return sessionStorage.getItem(personaKey) === "operator"
      ? "operator"
      : "seller";
  } catch {
    return "seller";
  }
}
function storePersona(persona: DemoPersona | null) {
  try {
    if (persona) sessionStorage.setItem(personaKey, persona);
    else sessionStorage.removeItem(personaKey);
  } catch {
    // 저장하지 못해도 지금 화면은 바뀐다.
  }
}
// 시연 자료와 화면 선택을 모두 처음 상태로 돌린다.
export function restartDemo(tour = false) {
  storePersona(null);
  window.location.assign(tour ? "/home?tour=1" : "/home");
}
// 둘러보기: 가입하지 않은 방문자가 실제 화면을 메모리 자료로 써 본다. 서버에는 아무것도 보내지 않는다.
// 새로고침해도 이어지도록 세션 저장소에 남긴다. 저장소를 못 쓰면 주소의 ?tour=1로만 들어온다.
const tourKey = "seelo-tour";
export function tourRequested(search: string): boolean {
  const asked = new URLSearchParams(search).get("tour") === "1";
  try {
    if (asked) sessionStorage.setItem(tourKey, "1");
    return asked || sessionStorage.getItem(tourKey) === "1";
  } catch {
    return asked;
  }
}
export function startTour() {
  storePersona(null);
  window.location.assign("/home?tour=1");
}
export function endTour(path = "/") {
  storePersona(null);
  try {
    sessionStorage.removeItem(tourKey);
  } catch {
    // 저장소를 못 쓰면 주소에 ?tour=1이 없는 것만으로 끝난다.
  }
  window.location.assign(path);
}
export function useSession() {
  const runtime = useRuntime();
  return useQuery({
    queryKey: sessionKey,
    queryFn: async ({ signal }) => {
      try {
        return await runtime.auth.me(signal);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    enabled: runtime.mode !== "demo",
    initialData:
      runtime.mode === "demo" ? demoUsers[storedPersona()] : undefined,
    staleTime: 30_000,
  });
}
export function useLogin() {
  const runtime = useRuntime();
  return useMutation({
    mutationFn: runtime.auth.login,
    onSuccess: async ({ user }) => {
      await runtime.queryClient.cancelQueries({ queryKey: sessionKey });
      await runtime.clearCommerce();
      runtime.queryClient.setQueryData(sessionKey, user);
    },
  });
}
export function useLogout() {
  const runtime = useRuntime();
  return useMutation({
    mutationFn: async () => {
      if (runtime.mode !== "demo") await runtime.auth.logout();
    },
    onSuccess: async () => {
      await runtime.queryClient.cancelQueries();
      runtime.queryClient.clear();
      runtime.queryClient.setQueryData(
        sessionKey,
        runtime.mode === "demo" ? demoUsers[storedPersona()] : null,
      );
    },
  });
}
// 시연에서 사장님·운영자 화면을 바꾼다. 시연 자료는 그대로 두고 조회 결과만 새로 받는다.
// 같은 화면에 머물러도 동작하도록 조회 결과를 지우지 않고 다시 받는다.
export async function switchDemoPersona(
  runtime: Runtime,
  persona: DemoPersona,
) {
  storePersona(persona);
  runtime.queryClient.setQueryData(sessionKey, demoUsers[persona]);
  await runtime.queryClient.invalidateQueries({ predicate: isCommerce });
}
export async function acceptSession(runtime: Runtime, user: User) {
  await runtime.queryClient.cancelQueries({ queryKey: sessionKey });
  await runtime.clearCommerce();
  runtime.queryClient.setQueryData(sessionKey, user);
}
