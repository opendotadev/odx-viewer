import { useState } from "react";
import type { TreeNode } from "../api";
import type { OdxWorkerClient } from "../worker/odx-client";
import { useLang, t, typeLabel } from "../i18n";
import { getTypeStyle } from "../typeStyles";
import { safeFilename } from "../download";
import { CompareView } from "./CompareView";
import { CopyButton } from "./CopyButton";
import { DownloadButton } from "./DownloadButton";
import { EncodeDecodePanel } from "./EncodeDecodePanel";

type CompareKind = "SERVICE" | "LAYER" | null;

const LAYER_TYPES = new Set([
  "PROTOCOL",
  "FUNCTIONAL_GROUP",
  "BASE_VARIANT",
  "ECU_VARIANT",
  "ECU_SHARED_DATA",
]);

function compareKind(node: TreeNode): CompareKind {
  if (node.type === "SERVICE" && node.id.includes("/svc:")) return "SERVICE";
  if (LAYER_TYPES.has(node.type) && node.id.startsWith("layer:") && !node.id.includes("/svc:")) return "LAYER";
  return null;
}

function renderValue(v: unknown): React.ReactNode {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  const s = String(v);
  if (s.includes("\n")) {
    return <pre className="attr-pre">{s}</pre>;
  }
  return s;
}

function pathSegments(id: string): string[] {
  return id.split("/").map((seg) => {
    const colon = seg.indexOf(":");
    return colon >= 0 ? seg.slice(colon + 1) : seg;
  });
}

interface DetailProps {
  node: TreeNode | null;
  client: OdxWorkerClient | null;
  onNavigate?: (nodeId: string) => void;
  compareTarget?: TreeNode | null;
  onSetCompareTarget?: (node: TreeNode | null) => void;
}

export function DetailPanel(props: DetailProps) {
  const { lang } = useLang();
  if (!props.node) {
    return <div className="detail empty">{t("selectNode", lang)}</div>;
  }
  return <DetailBody key={props.node.id} {...props} node={props.node} />;
}

function DetailBody({
  node,
  client,
  onNavigate,
  compareTarget,
  onSetCompareTarget,
}: DetailProps & { node: TreeNode }) {
  const { lang } = useLang();
  const [comparing, setComparing] = useState(false);
  const kind = compareKind(node);
  const isTarget = compareTarget?.id === node.id;
  const targetUsable =
    compareTarget != null &&
    compareTarget.id !== node.id &&
    kind != null &&
    compareKind(compareTarget) === kind;

  const entries = Object.entries(node.attributes ?? {});
  const idParts = node.id.split("/");
  const segments = pathSegments(node.id);
  const trail = segments.slice(0, -1);
  const style = getTypeStyle(node.type);

  return (
    <div className="detail">
      {trail.length > 0 && (
        <nav className="breadcrumb" aria-label="Node path">
          {trail.map((seg, i) => (
            <span key={i} className="crumb">
              {i > 0 && <span className="crumb-sep">›</span>}
              {onNavigate ? (
                <button
                  type="button"
                  className="crumb-btn"
                  onClick={() => onNavigate(idParts.slice(0, i + 1).join("/"))}
                  title={`Go to ${seg}`}
                >
                  {seg}
                </button>
              ) : (
                <span className="crumb-btn">{seg}</span>
              )}
            </span>
          ))}
          <span className="crumb">
            <span className="crumb-sep">›</span>
            <span className="crumb-btn current">{segments[segments.length - 1]}</span>
          </span>
        </nav>
      )}

      <div className="detail-header">
        <div
          className="detail-icon"
          style={{ background: style.iconBg, color: style.iconColor }}
        >
          {style.glyph}
        </div>
        <div className="detail-title-block">
          <div className="detail-title-row">
            <h2>{node.name}</h2>
            {node.type === "SERVICE" && typeof node.attributes?.requestSid === "string" && (
              <span className="sid-chip" title="Request service id (SID)">
                {node.attributes.requestSid}
              </span>
            )}
            <span
              className="type-pill"
              style={{ background: style.typeBg, color: style.typeColor }}
            >
              {typeLabel(node.type, lang)}
            </span>
          </div>
          {node.label && <p className="detail-desc">{node.label}</p>}
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="muted">{t("noAttributes", lang)}</p>
      ) : (
        <div className="attr-section">
          <div className="section-label">{t("attributes", lang)}</div>
          <div className="attr-grid">
            {entries.map(([k, v]) => (
              <div className="attr-card" key={k}>
                <div className="attr-card-key">{k}</div>
                <div className="attr-card-val">{renderValue(v)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {kind && client && onSetCompareTarget && (
        <CompareBar
          node={node}
          kind={kind}
          isTarget={isTarget}
          targetUsable={targetUsable}
          compareTarget={compareTarget ?? null}
          onSetCompareTarget={onSetCompareTarget}
          onCompare={() => setComparing(true)}
        />
      )}

      {comparing && targetUsable && compareTarget && (
        <CompareView
          leftId={compareTarget.id}
          rightId={node.id}
          onClose={() => setComparing(false)}
        />
      )}

      {node.type === "SERVICE" && client && (
        <EncodeDecodePanel client={client} serviceId={node.id} />
      )}

      <div className="detail-id">
        <span className="muted">{node.id}</span>
        <CopyButton value={node.id} title="Copy node id" />
        <DownloadButton
          filename={safeFilename(node.name, "node")}
          data={{
            id: node.id,
            type: node.type,
            name: node.name,
            label: node.label,
            attributes: node.attributes,
          }}
          title="Download this node as JSON"
        />
      </div>
    </div>
  );
}

function CompareBar({
  node,
  kind,
  isTarget,
  targetUsable,
  compareTarget,
  onSetCompareTarget,
  onCompare,
}: {
  node: TreeNode;
  kind: "SERVICE" | "LAYER";
  isTarget: boolean;
  targetUsable: boolean;
  compareTarget: TreeNode | null;
  onSetCompareTarget: (n: TreeNode | null) => void;
  onCompare: () => void;
}) {
  const { lang } = useLang();
  const kindWord = kind === "LAYER" ? t("layerWord", lang) : t("serviceWord", lang);

  if (isTarget) {
    return (
      <div className="compare-card">
        <div className="compare-cta">
          <span className="compare-cta-icon">📌</span>
          <div className="compare-cta-text">
            <div className="compare-cta-title">{t("pinnedAsTarget", lang)}</div>
          </div>
          <button type="button" className="compare-change-btn" onClick={() => onSetCompareTarget(null)}>
            {t("unpin", lang)}
          </button>
        </div>
      </div>
    );
  }

  if (targetUsable && compareTarget) {
    return (
      <div className="compare-card">
        <div className="compare-result-head">
          <div className="compare-result-names">
            <span className="compare-result-name">{node.name}</span>
            <span className="compare-result-arrow">↔</span>
            <span className="compare-result-name">{compareTarget.name}</span>
          </div>
          <div className="compare-result-actions">
            <button type="button" className="compare-change-btn" onClick={() => onSetCompareTarget(node)}>
              {t("change", lang)}
            </button>
            <button type="button" className="compare-clear-btn" onClick={() => onSetCompareTarget(null)}>
              {t("clearComparison", lang)}
            </button>
          </div>
        </div>
        <button type="button" className="btn-primary" onClick={onCompare}>
          {t("compareWith", lang)} {compareTarget.name}
        </button>
      </div>
    );
  }

  if (compareTarget && !targetUsable && compareTarget.id !== node.id) {
    return (
      <div className="compare-card">
        <div className="compare-cta">
          <span className="compare-cta-icon">⇄</span>
          <div className="compare-cta-text">
            <div className="compare-cta-title">{t("compareTitle", lang)}</div>
            <div className="compare-cta-sub">
              {t("targetMismatch", lang)} {kindWord}
            </div>
          </div>
          <button type="button" className="btn-primary" onClick={() => onSetCompareTarget(node)}>
            {t("setAsTarget", lang)}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="compare-card">
      <div className="compare-cta">
        <span className="compare-cta-icon">⇄</span>
        <div className="compare-cta-text">
          <div className="compare-cta-title">{t("compareTitle", lang)}</div>
          <div className="compare-cta-sub">
            {t("compareSubtitle1", lang)} {kindWord}{t("compareSubtitle2", lang)}
          </div>
        </div>
        <button type="button" className="btn-primary" onClick={() => onSetCompareTarget(node)}>
          {t("setAsTarget", lang)}
        </button>
      </div>
    </div>
  );
}
