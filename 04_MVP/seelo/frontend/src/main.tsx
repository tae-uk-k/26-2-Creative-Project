import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/router";
import {
  createRuntime,
  RuntimeProvider,
  tourRequested,
  type RuntimeMode,
} from "./app/runtime";
import type { VideoBackend } from "./commerce/video-gateway";

const requested =
  import.meta.env.VITE_COMMERCE_MODE ??
  (["demo", "video"].includes(import.meta.env.MODE)
    ? import.meta.env.MODE
    : "api");
if (!["api", "demo", "video"].includes(requested))
  throw new Error("VITE_COMMERCE_MODE는 api·demo·video 중 하나여야 합니다.");
const mode = requested as RuntimeMode;
// 실제 서비스에서 '둘러보기'를 누르면 시연 자료로 같은 화면을 연다. 주소의 ?tour=1은 읽은 뒤 지운다.
const tour = mode === "api" && tourRequested(window.location.search);
if (new URLSearchParams(window.location.search).has("tour")) {
  const url = new URL(window.location.href);
  url.searchParams.delete("tour");
  window.history.replaceState(
    null,
    "",
    `${url.pathname}${url.search}${url.hash}`,
  );
}
function start(video: VideoBackend | null) {
  const runtime = createRuntime(tour ? "demo" : mode, video, { tour });
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <RuntimeProvider runtime={runtime}>
        <App />
      </RuntimeProvider>
    </StrictMode>,
  );
}
// 영상 시연 자료는 video 모드에서만 내려받는다.
if (mode === "video")
  void import("./commerce/video-gateway").then((module) =>
    start(module.createVideoBackend()),
  );
else start(null);
