import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/router";
import {
  createRuntime,
  RuntimeProvider,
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
function start(video: VideoBackend | null) {
  const runtime = createRuntime(mode, video);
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
