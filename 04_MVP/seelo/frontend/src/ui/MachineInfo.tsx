import { ChevronDown } from "lucide-react";
import { jsonLdValue, machineReadable } from "../commerce/machine";
import type { Platform } from "../commerce/schemas";
import { Facts } from "./Display";
import styles from "./MachineInfo.module.css";

// AI가 읽는 정보. 비교 화면에서는 글만 보여서 표·출처·접힌 원문·JSON-LD가 안 보인다.
// TDS BoardRow처럼 제목 한 줄을 누르면 펼친다. JSON-LD 원문은 운영자에게만 보인다.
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
  const rows: [string, string][] = [
    [info.table ? "사양 표" : "사양 목록", `${info.rows}줄`],
    ["출처 표시", `${info.sources}개`],
  ];
  if (info.faq) rows.push(["자주 묻는 질문", `${info.faq}개`]);
  if (info.folded) rows.push(["접어 둔 자료 원문", `${info.folded}개`]);
  rows.push(["구조화 데이터 (JSON-LD)", jsonLdValue(info, platform, showCode)]);
  return (
    <details className={styles.box}>
      <summary className={styles.summary}>
        <span className={styles.head}>
          <span className={styles.title}>AI가 읽는 정보</span>
          <span className={styles.caption}>
            사양 {info.rows}줄, 출처 {info.sources}개
          </span>
        </span>
        <ChevronDown className={styles.chevron} aria-hidden="true" />
      </summary>
      <div className={styles.body}>
        <Facts items={rows} />
        {showCode && info.jsonLd && (
          <pre className={styles.code} aria-label="JSON-LD 원문">
            {info.jsonLd.text}
          </pre>
        )}
      </div>
    </details>
  );
}
