import "../styles/base.css";
import { useEffect, useRef, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { consumeOAuthReturn, safeReturnTo } from "../api/auth";
import { useStores } from "./commerce";
import {
  acceptSession,
  endTour,
  restartDemo,
  switchDemoPersona,
  useRuntime,
  useSession,
} from "./runtime";
import {
  LoginPage,
  PasswordPage,
  PendingSignupPage,
  SignupPage,
  SignupSentPage,
  VerifyPage,
} from "../pages/auth";
import { AccountPage } from "../pages/account";
import {
  AdminAuditPage,
  AdminJobsPage,
  AdminMemberPage,
  AdminMembersPage,
  AdminOverviewPage,
} from "../pages/admin";
import { DiagnosisPage } from "../pages/diagnosis";
import { ExposurePage } from "../pages/exposure";
import { HomePage } from "../pages/home";
import { LandingPage } from "../pages/landing/Landing";
import { PrivacyPage, TermsPage } from "../pages/legal";
import { MeasurePage } from "../pages/measure";
import { OperatorPage } from "../pages/operator";
import { PlanPage } from "../pages/plan";
import { ProductPage } from "../pages/product";
import { ReportPage } from "../pages/report";
import {
  StoreHomePage,
  StoreNewPage,
  StoreSettingsPage,
  StoresPage,
} from "../pages/stores";
import { NotFoundPage, QueryState } from "../pages/common";
import { AppShell, type ShellRole } from "../ui/AppShell";
import { Page } from "../ui/Layout";

export function SessionGuard() {
  const session = useSession();
  const location = useLocation();
  if (session.isPending || session.error)
    return (
      <Page width="medium">
        <QueryState
          pending={session.isPending}
          error={session.error}
          retry={session.refetch}
        />
      </Page>
    );
  if (!session.data)
    return (
      <Navigate
        to={`/login?returnTo=${encodeURIComponent(`${location.pathname}${location.search}${location.hash}`)}`}
        replace
      />
    );
  return <Outlet />;
}
// 운영자에게 내 스토어가 없으면 판매자 메뉴를 숨긴다. 판매자에게는 운영 관리를 보이지 않는다.
function useShellRole(): ShellRole {
  const session = useSession();
  const stores = useStores();
  if (session.data?.role !== "admin") return "seller";
  return stores.data?.length ? "both" : "operator";
}
function ShellLayout() {
  const runtime = useRuntime();
  const session = useSession();
  const navigate = useNavigate();
  const role = useShellRole();
  return (
    <AppShell
      email={session.data?.email}
      role={role}
      demo={
        runtime.mode === "demo"
          ? {
              persona: session.data?.role === "admin" ? "operator" : "seller",
              onPersona: (persona) =>
                void switchDemoPersona(runtime, persona).then(() =>
                  navigate(persona === "operator" ? "/operator" : "/home"),
                ),
              onRestart: () => restartDemo(runtime.tour),
              onEnd: runtime.tour ? () => endTour("/") : undefined,
            }
          : undefined
      }
    />
  );
}
// 로그인 전에는 랜딩, 로그인했으면 홈으로 간다. 시연·영상 모드는 발표용으로 랜딩을 그대로 보여 준다.
// 로그인한 사용자가 주소를 직접 열면 앱으로 보낸다. 머리글 로고로 들어오면 랜딩을 그대로 보여 준다.
function Root() {
  const { mode, tour } = useRuntime();
  const session = useSession();
  const location = useLocation();
  const fromLogo =
    (location.state as { landing?: boolean } | null)?.landing === true;
  if (mode === "api" && session.data && !fromLogo)
    return <Navigate to="/home" replace />;
  // 둘러보기는 실제 서비스에서 로그인하지 않은 방문자에게만 보인다. 발표용 시연 빌드에는 없다.
  const tourState = tour
    ? "active"
    : mode === "api" && !session.data
      ? "available"
      : "off";
  return <LandingPage signedIn={Boolean(session.data)} tour={tourState} />;
}
// 영상 시연을 처음 상태로 돌린다. 자료·로그인을 지우고 소개 화면으로 간다.
function VideoReset() {
  const { video } = useRuntime();
  useEffect(() => {
    video?.reset();
    window.location.replace("/");
  }, [video]);
  return null;
}
// 영상 시연의 소셜 로그인. 동의 화면 없이 돌아온다(서버의 가짜 외부 호출 모드와 같은 흐름).
function VideoOAuth() {
  const runtime = useRuntime();
  const navigate = useNavigate();
  const { provider = "" } = useParams();
  const [params] = useSearchParams();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !runtime.video) return;
    done.current = true;
    const target = runtime.video.social(
      provider === "kakao" ? "kakao" : "google",
      params.get("intent") === "signup" ? "signup" : "login",
    );
    if (target !== "/home") {
      navigate(target, { replace: true });
      return;
    }
    void runtime.auth
      .me()
      .then((user) => acceptSession(runtime, user))
      .then(() => navigate(consumeOAuthReturn(), { replace: true }));
  }, [navigate, params, provider, runtime]);
  return (
    <Page width="narrow">
      <QueryState pending error={null} retry={() => undefined} lines={1} />
    </Page>
  );
}
function Entry() {
  const { mode } = useRuntime();
  const session = useSession();
  const [params] = useSearchParams();
  if (mode === "demo") return <Navigate to="/home" replace />;
  if (session.isPending || session.error)
    return (
      <Page width="narrow">
        <QueryState
          pending={session.isPending}
          error={session.error}
          retry={session.refetch}
        />
      </Page>
    );
  return session.data ? (
    <Navigate to={safeReturnTo(params.get("returnTo"))} replace />
  ) : (
    <LoginPage />
  );
}
// 소셜 로그인은 /home으로 돌아온다. 로그인 전에 보던 화면이 있으면 그곳으로 이어 간다.
function HomeRoute() {
  const [stored] = useState(() => {
    try {
      return sessionStorage.getItem("seelo-oauth-return");
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (stored !== null) consumeOAuthReturn();
  }, [stored]);
  const target = stored !== null ? safeReturnTo(stored) : "/home";
  const session = useSession();
  const stores = useStores();
  if (target !== "/home") return <Navigate to={target} replace />;
  // 내 스토어가 없는 운영자의 첫 화면은 운영 관리다.
  if (session.data?.role === "admin" && stores.data?.length === 0)
    return <Navigate to="/operator" replace />;
  return <HomePage />;
}
function LegacyProducts() {
  const { storeId = "" } = useParams();
  const location = useLocation();
  return <Navigate to={`/stores/${storeId}${location.search}`} replace />;
}
export function AppRoutes() {
  const { mode } = useRuntime();
  const authPage = (page: React.ReactNode) =>
    mode === "demo" ? <Navigate to="/home" replace /> : page;
  return (
    <Routes>
      <Route index element={<Root />} />
      <Route path="login" element={<Entry />} />
      <Route path="signup" element={authPage(<SignupPage />)} />
      <Route path="signup/sent" element={authPage(<SignupSentPage />)} />
      <Route path="verify-email/:token" element={authPage(<VerifyPage />)} />
      <Route path="password/forgot" element={authPage(<PasswordPage />)} />
      <Route
        path="password/reset/:token"
        element={authPage(<PasswordPage reset />)}
      />
      <Route
        path="signup/kakao-email"
        element={authPage(<PendingSignupPage />)}
      />
      <Route path="signup/terms" element={authPage(<PendingSignupPage />)} />
      {mode === "video" && (
        <>
          <Route path="demo/reset" element={<VideoReset />} />
          <Route path="demo/oauth/:provider" element={<VideoOAuth />} />
        </>
      )}
      <Route path="terms" element={<TermsPage />} />
      <Route path="diagnosis" element={<DiagnosisPage />} />
      <Route path="privacy" element={<PrivacyPage />} />
      <Route element={<SessionGuard />}>
        <Route element={<ShellLayout />}>
          <Route path="home" element={<HomeRoute />} />
          <Route path="stores" element={<StoresPage />} />
          <Route path="stores/new" element={<StoreNewPage />} />
          <Route path="stores/:storeId" element={<StoreHomePage />} />
          <Route
            path="stores/:storeId/settings"
            element={<StoreSettingsPage />}
          />
          <Route path="stores/:storeId/products" element={<LegacyProducts />} />
          <Route
            path="stores/:storeId/products/:productId"
            element={<ProductPage />}
          />
          <Route
            path="stores/:storeId/products/:productId/plans/:planId"
            element={<PlanPage />}
          />
          <Route
            path="stores/:storeId/products/:productId/report"
            element={<ReportPage />}
          />
          <Route
            path="stores/:storeId/products/:productId/measure"
            element={<MeasurePage />}
          />
          <Route path="exposure" element={<ExposurePage />} />
          <Route path="operator" element={<OperatorPage />} />
          <Route path="operator/overview" element={<AdminOverviewPage />} />
          <Route path="operator/members" element={<AdminMembersPage />} />
          <Route
            path="operator/members/:userId"
            element={<AdminMemberPage />}
          />
          <Route path="operator/jobs" element={<AdminJobsPage />} />
          <Route path="operator/audit" element={<AdminAuditPage />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
