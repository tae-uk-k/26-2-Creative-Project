import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, ScanSearch } from "lucide-react";
import type { GeoCheck, GeoCheckItem } from "../api/geoCheck";
import { useRuntime, useSession } from "../app/runtime";
import { Button, ButtonLink, TextButton, TextLink } from "../ui/Button";
import { Badge, Panel } from "../ui/Display";
import { TextField } from "../ui/Field";
import { Stack } from "../ui/Layout";
import { Timeline } from "../ui/Steps";
import { ErrorMessage } from "./common";
import styles from "./diagnosis.module.css";

// 랜딩 '무료 진단받기'. 가입 없이 상품 페이지를 코드로 점검해 점수를 보여 주고, 끝나면 가입을 권한다.
// 실제 AI 답변 진단(ChatGPT·Gemini)은 가입·스토어 연결 뒤 AI 노출 보드에서 본다.
export function DiagnosisPage() {
  const runtime = useRuntime();
  const session = useSession();
  useEffect(() => {
    const title = document.title;
    document.title = "쇼핑몰 상품 정보 무료 진단 · seelo";
    return () => {
      document.title = title;
    };
  }, []);
  const video = runtime.mode === "video";
  const [params, setParams] = useSearchParams();
  // 가입·로그인 뒤 돌아오면 진단하던 주소를 다시 채운다. 영상 시연은 시연 상품 주소를 미리 채운다.
  const [url, setUrl] = useState(
    () =>
      params.get("url")?.slice(0, 2048) ??
      runtime.video?.hints.diagnosisUrl ??
      "",
  );
  const check = useMutation({
    mutationFn: (value: string) => runtime.geoCheck.check(value),
  });
  // 영상 시연은 점검 과정을 보여 주다가 화면을 누르면 결과로 넘어간다.
  const [revealed, setRevealed] = useState(!video);
  const start = (value: string) => {
    setRevealed(!video);
    check.mutate(value);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!check.isPending && url.trim()) start(url.trim());
  };
  // 진단 중에 가입·로그인하러 갔다가 돌아오면 같은 주소로 다시 진단한다. 새로고침에 다시 돌지 않게 표시를 지운다.
  const resume = params.get("run") === "1" ? url.trim() : "";
  const resumed = useRef(false);
  useEffect(() => {
    if (!resume || resumed.current) return;
    resumed.current = true;
    setParams({ url: resume }, { replace: true });
    start(resume);
    // 돌아온 처음 한 번만 실행한다.
  }, []);
  const waiting = check.isPending || (check.isSuccess && !revealed);
  useEffect(() => {
    if (!video || !waiting) return;
    const reveal = (event: MouseEvent) => {
      // 가입·로그인 버튼은 그대로 눌리게 둔다.
      if ((event.target as Element | null)?.closest("a, button")) return;
      setRevealed(true);
    };
    document.addEventListener("click", reveal);
    return () => document.removeEventListener("click", reveal);
  }, [video, waiting]);
  const signedIn = Boolean(session.data);
  return (
    <div className={styles.shell}>
      <header className={styles.bar}>
        <Link to="/" aria-label="seelo 소개 화면">
          <img src="/images/logo.png" width="78" height="38" alt="seelo" />
        </Link>
        <Link className={styles.login} to={signedIn ? "/home" : "/login"}>
          {signedIn ? "내 스토어" : "로그인"}
        </Link>
      </header>
      <main id="main" className={styles.main}>
        {waiting ? (
          <Progress
            url={url.trim()}
            signedIn={signedIn}
            stepMs={video ? 1100 : 2000}
          />
        ) : check.data ? (
          <Result
            result={check.data}
            signedIn={signedIn}
            onRetry={() => {
              check.reset();
              setUrl("");
            }}
          />
        ) : (
          <Stack>
            <div className={styles.intro}>
              <span className={styles.eyebrow}>무료 진단</span>
              <h1>AI가 내 상품을 읽을 수 있을까요?</h1>
              <p>
                상품 페이지 주소를 넣으면 AI 검색이 상품 정보를 읽기 좋은지 바로
                점검해 점수로 알려 드려요. 가입하지 않아도 돼요.
              </p>
            </div>
            <Panel>
              <form className={styles.form} onSubmit={submit}>
                <TextField
                  label="상품 페이지 주소"
                  name="url"
                  inputMode="url"
                  autoComplete="url"
                  maxLength={2048}
                  required
                  placeholder="smartstore.naver.com/내스토어/products/123"
                  hint="스마트스토어·카페24 상품 상세 주소를 넣어 주세요."
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                />
                <ErrorMessage error={check.error} />
                <Button
                  type="submit"
                  size="lg"
                  block
                  loading={check.isPending}
                  icon={<ScanSearch aria-hidden="true" />}
                >
                  무료 진단하기
                </Button>
              </form>
            </Panel>
            <ul className={styles.checks} aria-label="점검하는 것">
              <li>AI 수집기가 페이지에 들어올 수 있는지</li>
              <li>이미지가 아닌 글로 읽을 수 있는 설명이 있는지</li>
              <li>상품명·가격을 정확히 알려 주는 구조화 데이터가 있는지</li>
              <li>소재·크기·원산지 같은 핵심 정보가 글로 있는지</li>
            </ul>
          </Stack>
        )}
      </main>
    </div>
  );
}
// 서버가 점검하는 순서(geo_check.check). 요청 한 번으로 끝나므로 단계는 시간에 맞춰 넘기고,
// 마지막 단계는 결과가 올 때까지 진행 중으로 둔다.
const checkSteps = [
  {
    key: "access",
    title: "AI 수집기 접근 확인",
    text: "robots.txt에서 ChatGPT·Gemini 수집기를 막고 있는지 봐요.",
  },
  {
    key: "page",
    title: "상품 페이지 읽기",
    text: "AI 수집기처럼 상품 페이지를 받아 와요.",
  },
  {
    key: "text",
    title: "읽을 수 있는 글 확인",
    text: "이미지 속 글이 아닌 본문 글이 충분한지 봐요.",
  },
  {
    key: "schema",
    title: "구조화 데이터 확인",
    text: "상품명·가격을 알려 주는 구조화 데이터를 찾아요.",
  },
  {
    key: "facts",
    title: "핵심 상품 정보 확인",
    text: "소재·크기·원산지 같은 정보가 글로 있는지 봐요.",
  },
  {
    key: "meta",
    title: "메타 정보 확인",
    text: "검색·공유에 쓰는 제목과 설명을 봐요.",
  },
];
function Progress({
  url,
  signedIn,
  stepMs,
}: {
  url: string;
  signedIn: boolean;
  stepMs: number;
}) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (step >= checkSteps.length - 1) return;
    const timer = setTimeout(() => setStep((value) => value + 1), stepMs);
    return () => clearTimeout(timer);
  }, [step, stepMs]);
  // 돌아오면 같은 주소로 다시 진단한다.
  const back = `/diagnosis?url=${encodeURIComponent(url)}&run=1`;
  return (
    <Stack>
      <Panel aria-label="진단 진행">
        <div className={styles.progress}>
          <span className={styles.url}>{url}</span>
          <strong className={styles.scoreTitle}>
            AI가 읽는 방식으로 점검하고 있어요
          </strong>
          <p role="status">{checkSteps[step].title} 중</p>
        </div>
        <Timeline
          label="점검 단계"
          items={checkSteps.map((item, index) => ({
            key: item.key,
            title: item.title,
            state: index < step ? "done" : index === step ? "current" : "todo",
            busy: index === step,
            content: index === step ? item.text : undefined,
          }))}
        />
      </Panel>
      {/* 기다리는 동안 가입하면 얻는 것을 알린다. 가입하고 돌아오면 같은 주소로 다시 진단한다.
          서비스에 실제로 있는 기능만 적는다(정비 전 자동 진단·AI 정비안·전후 보고서). */}
      {!signedIn && (
        <Panel className={styles.cta} aria-label="가입 안내">
          <strong>가입하면 AI 답변 속 실제 노출 빈도를 알 수 있어요</strong>
          <ul className={styles.checks} aria-label="가입하면 할 수 있는 것">
            <li>ChatGPT·Gemini 답변 속 내 상품 노출 측정</li>
            <li>AI가 상세페이지 정비안 작성</li>
            <li>정비 전후 노출 변화 보고서</li>
          </ul>
          <ButtonLink
            to={`/signup?returnTo=${encodeURIComponent(back)}`}
            size="lg"
            block
            iconRight={<ArrowRight aria-hidden="true" />}
          >
            가입하고 실제 노출 확인하기
          </ButtonLink>
          <p className={styles.hint}>
            이미 계정이 있나요?{" "}
            <TextLink to={`/login?returnTo=${encodeURIComponent(back)}`}>
              로그인
            </TextLink>
          </p>
        </Panel>
      )}
    </Stack>
  );
}
const statusLabel: Record<
  GeoCheckItem["status"],
  [string, "green" | "orange" | "red" | "neutral"]
> = {
  pass: ["좋아요", "green"],
  partial: ["보완 필요", "orange"],
  fail: ["부족해요", "red"],
  unknown: ["확인 못함", "neutral"],
};
function Result({
  result,
  signedIn,
  onRetry,
}: {
  result: GeoCheck;
  signedIn: boolean;
  onRetry: () => void;
}) {
  const next = `/stores/new?from=diagnosis&storeUrl=${encodeURIComponent(result.storeUrl)}`;
  const tone =
    result.score === null
      ? "neutral"
      : result.score >= 80
        ? "good"
        : result.score >= 50
          ? "fair"
          : "poor";
  return (
    <Stack>
      <Panel aria-label="진단 점수">
        <div className={styles.score} data-tone={tone}>
          <span className={styles.url}>{result.url}</span>
          {result.score === null ? (
            <>
              <strong className={styles.scoreTitle}>
                본문 점수는 가입 후 확인할 수 있어요
              </strong>
              <p>{result.unreadReason}</p>
            </>
          ) : (
            <>
              <strong className={styles.number}>
                {result.score}
                <small>/100점</small>
              </strong>
              <strong className={styles.scoreTitle}>{result.grade}</strong>
            </>
          )}
        </div>
      </Panel>
      <ul className={styles.items} aria-label="항목별 결과">
        {result.items.map((item) => {
          const [label, badge] = statusLabel[item.status];
          return (
            <li key={item.key}>
              {/* 이유 설명은 접어 둔다. 항목을 누르면 펼친다. */}
              <details>
                <summary className={styles.itemHead}>
                  <strong>{item.title}</strong>
                  <span className={styles.itemMeta}>
                    {item.status !== "unknown" && (
                      <span className={styles.points}>
                        {item.points}/{item.max}
                      </span>
                    )}
                    <Badge tone={badge} dot>
                      {label}
                    </Badge>
                    <ChevronDown
                      className={styles.chevron}
                      aria-hidden="true"
                    />
                  </span>
                </summary>
                <p>{item.message}</p>
              </details>
            </li>
          );
        })}
      </ul>
      {/* 무료 진단이 끝나면 가입을 권한다. 실제 AI 답변 진단은 가입·스토어 연결 뒤에 한다. */}
      <Panel className={styles.cta} aria-label="다음 단계">
        <strong>실제 AI 답변에도 나오는지 확인해 보세요</strong>
        <p>ChatGPT·Gemini 답변에 내 상품이 나오는지 측정해요.</p>
        <ButtonLink
          to={signedIn ? next : `/signup?returnTo=${encodeURIComponent(next)}`}
          size="lg"
          block
          iconRight={<ArrowRight aria-hidden="true" />}
        >
          {signedIn
            ? "스토어 연결하고 AI 답변 진단 받기"
            : "가입하고 AI 답변 진단 받기"}
        </ButtonLink>
        <TextButton className={styles.retry} onClick={onRetry}>
          다른 상품 진단하기
        </TextButton>
      </Panel>
    </Stack>
  );
}
