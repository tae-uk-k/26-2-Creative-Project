import { Bot } from "lucide-react";
import {
  jsonLdAbsentReason,
  machineReadable,
  type MachineReadable,
} from "../commerce/machine";
import type { Platform } from "../commerce/schemas";
import { Facts } from "./Display";
import styles from "./MachineInfo.module.css";

// 'AI가 읽는 정보'. 사람이 읽는 비교 화면에서 사라지는 구조를 쉬운 말로 알려 준다.
// 접힌 줄 하나에 핵심을 보이고, 펼치면 항목별로 보여 준다. JSON-LD 원문은 운영자에게만 보인다.
export function MachineInfo({
  html,
  platform,
  showCode = false,
}: {
  html: string;
  platform: Platform;
  showCode?: boolean;
}) {
  const info = machineReadable(html);
  if (!info) return null;
  const jsonLd = info.jsonLd
    ? `넣음 · 속성 ${info.jsonLd.properties}개`
    : info.jsonLdInvalid
      ? "형식 오류 · 저장 전에 확인이 필요합니다"
      : `넣지 않음 · ${jsonLdAbsentReason(platform, showCode)}`;
  return (
    <details className={styles.box}>
      <summary className={styles.summary}>
        <Bot aria-hidden="true" />
        <span className={styles.title}>AI가 읽는 정보</span>
        <span className={styles.brief}>{brief(info)}</span>
      </summary>
      <div className={styles.body}>
        <Facts
          items={[
            [
              "넣는 위치",
              "기존 본문 끝의 seelo 상품 정보 영역. 기존 본문은 그대로 둡니다",
            ],
            [
              "정리 방식",
              info.table
                ? `이름·값 표 ${info.rows}줄`
                : `"이름: 값" 문단 ${info.rows}줄`,
            ],
            ["출처 표시", `${info.sources}개`],
            ...(info.faq
              ? ([["자주 묻는 질문", `${info.faq}개`]] as [string, string][])
              : []),
            ...(info.folded
              ? ([
                  [
                    "접힌 자료 원문",
                    `${info.folded}개 · 화면에서는 접혀 있고 AI·검색엔진은 읽습니다`,
                  ],
                ] as [string, string][])
              : []),
            ["구조화 데이터(JSON-LD)", jsonLd],
          ]}
        />
        {showCode && info.jsonLd && (
          <pre className={styles.code} aria-label="JSON-LD 원문">
            {info.jsonLd.text}
          </pre>
        )}
      </div>
    </details>
  );
}
function brief(info: MachineReadable) {
  return [
    info.table ? `표 ${info.rows}줄` : `문단 ${info.rows}줄`,
    `출처 ${info.sources}개`,
    info.folded ? `접힌 원문 ${info.folded}개` : null,
    info.jsonLd ? "JSON-LD 넣음" : "JSON-LD 없음",
  ]
    .filter(Boolean)
    .join(" · ");
}
