import { useEffect, useState } from "react";
import {
  formatError,
  type CompareResult,
  type CompareRow,
  type DiffStatus,
} from "../api";
import { useLang, t } from "../i18n";
import { safeFilename } from "../download";
import { CopyButton } from "./CopyButton";
import { DownloadButton } from "./DownloadButton";

/**
 * Client-side compare of two nodes. For now a simple attribute-level diff;
 * full parameter-level compare comes with Phase 4 (codec).
 */
function compareNodesLocal(
  leftId: string,
  rightId: string,
): CompareResult {
  // Phase 4 will implement deep comparison using the model.
  // For now, return a minimal result indicating the feature is not yet available.
  const isService = leftId.includes("/svc:");
  return {
    kind: isService ? "SERVICE" : "LAYER",
    leftId,
    rightId,
    leftLabel: leftId.split("/").pop()?.split(":").pop() ?? leftId,
    rightLabel: rightId.split("/").pop()?.split(":").pop() ?? rightId,
    attributes: [],
    parameters: [],
  };
}

export function CompareView({
  leftId,
  rightId,
  onClose,
}: {
  leftId: string;
  rightId: string;
  onClose: () => void;
}) {
  const { lang } = useLang();
  const [result, setResult] = useState<CompareResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setResult(null);
    setError(null);
    try {
      setResult(compareNodesLocal(leftId, rightId));
    } catch (e) {
      setError(formatError(e));
    }
  }, [leftId, rightId]);

  return (
    <div className="compare">
      <div className="compare-head">
        <h3>{t("compareTitle", lang)}</h3>
        <button className="link" type="button" onClick={onClose}>
          {t("close", lang)}
        </button>
      </div>

      {error && <div className="error-inline">{error}</div>}

      {result && (
        <>
          <div className="compare-cols">
            <span className="compare-col compare-left" title={result.leftId}>
              {result.leftLabel}
            </span>
            <span className="compare-col compare-right" title={result.rightId}>
              {result.rightLabel}
            </span>
          </div>

          <DiffTable
            caption={t("attributes", lang)}
            rows={result.attributes}
            rowLabel={t("facet", lang)}
            lang={lang}
          />
          <DiffTable
            caption={result.kind === "LAYER" ? t("servicesSection", lang) : t("requestParamsSection", lang)}
            rows={result.parameters}
            rowLabel={result.kind === "LAYER" ? t("serviceWord", lang) : t("parameter", lang)}
            emptyHint={
              result.kind === "LAYER"
                ? t("neitherLayerHasServices", lang)
                : t("neitherServiceHasParams", lang)
            }
            lang={lang}
          />

          <div className="pdu-actions" style={{ marginTop: 12 }}>
            <CopyButton
              value={JSON.stringify(result, null, 2)}
              label={t("copyJson", lang)}
              title={t("copyJson", lang)}
            />
            <DownloadButton
              filename={safeFilename(`${result.leftLabel}-vs-${result.rightLabel}`, "compare")}
              data={result}
              label={t("downloadJson", lang)}
              title={t("downloadJson", lang)}
            />
          </div>
        </>
      )}
    </div>
  );
}

function DiffTable({
  caption,
  rows,
  rowLabel,
  emptyHint,
  lang,
}: {
  caption: string;
  rows: CompareRow[];
  rowLabel: string;
  emptyHint?: string;
  lang: "zh" | "en";
}) {
  const differing = rows.filter((r) => r.status !== "SAME").length;
  if (rows.length === 0) {
    return (
      <div className="compare-section">
        <h4>{caption}</h4>
        <p className="muted">{emptyHint ?? t("nothingToCompare", lang)}</p>
      </div>
    );
  }
  return (
    <div className="compare-section">
      <h4>
        {caption}
        <span className="muted compare-count">
          {differing === 0 ? t("allIdentical", lang) : `${differing} ${t("nDiffer", lang)}`}
        </span>
      </h4>
      <table className="attr-table compare-table">
        <thead>
          <tr>
            <th className="compare-name-col">{rowLabel}</th>
            <th>{t("left", lang)}</th>
            <th>{t("right", lang)}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className={statusClass(r.status)}>
              <th>
                {r.name}
                <DiffBadge status={r.status} lang={lang} />
              </th>
              <td><DiffCell value={r.left} /></td>
              <td><DiffCell value={r.right} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DiffCell({ value }: { value: string | null }) {
  if (value == null) return <span className="muted">—</span>;
  return <span className="compare-val">{value}</span>;
}

function DiffBadge({ status, lang }: { status: DiffStatus; lang: "zh" | "en" }) {
  if (status === "SAME") return null;
  const label =
    status === "DIFFERENT"
      ? t("differs", lang)
      : status === "LEFT_ONLY"
        ? t("leftOnly", lang)
        : t("rightOnly", lang);
  return <span className={`diff-badge ${statusClass(status)}`}>{label}</span>;
}

function statusClass(status: DiffStatus): string {
  switch (status) {
    case "DIFFERENT": return "diff-different";
    case "LEFT_ONLY": return "diff-left-only";
    case "RIGHT_ONLY": return "diff-right-only";
    default: return "diff-same";
  }
}
