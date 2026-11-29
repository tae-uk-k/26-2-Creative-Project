import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, ScanSearch } from "lucide-react";
import type { GeoCheck, GeoCheckItem } from "../api/geoCheck";
import { useRuntime, useSession } from "../app/runtime";
import { Button, ButtonLink, TextButton } from "../ui/Button";
import { Badge, Notice, Panel } from "../ui/Display";
import { TextField } from "../ui/Field";
import { Stack } from "../ui/Layout";
import { ErrorMessage } from "./common";
import styles from "./diagnosis.module.css";

// 랜딩 '무료 진단받기'. 가입 없이 상품 페이지를 코드로 점검해 점수를 보여 주고, 끝나면 가입을 권한다.
// 실제 AI 답변 진단(ChatGPT·Gemini)은 가입·스토어 연결 뒤 AI 노출 보드에서 본다.
export function DiagnosisPage() {
  const runtime = useRuntime();
  const session = useSession();
  // 영상 시연은 시연 상품 주소를 미리 채운다.
  const [url, setUrl] = useState(() => runtime.video?.hints.diagnosisUrl ?? "");
  const check = useMutation({
    mutationFn: (value: string) => runtime.geoCheck.check(value),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!check.isPending && url.trim()) check.mutate(url.trim());
  };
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
        {check.data ? (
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
                {check.isPending && (
                  <Notice tone="progress">
                    AI 수집기처럼 페이지를 읽고 있어요. 15초쯤 걸릴 수 있어요.
                  </Notice>
                )}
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
              <div className={styles.itemHead}>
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
                </span>
              </div>
              <p>{item.message}</p>
            </li>
          );
        })}
      </ul>
      {/* 무료 진단이 끝나면 가입을 권한다. 실제 AI 답변 진단은 가입·스토어 연결 뒤에 한다. */}
      <Panel className={styles.cta} aria-label="다음 단계">
        <strong>실제 AI 답변에도 나오는지 확인해 보세요</strong>
        <p>
          가입하고 스토어를 연결하면 고객이 물을 만한 질문을 ChatGPT·Gemini에
          해서 내 상품이 답변에 나오는지 측정해요. 결과는 AI 노출 보드에서 볼 수
          있어요.
        </p>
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
