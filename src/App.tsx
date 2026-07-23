import {
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  formatError,
  type TreeNode,
} from "./api";
import { OdxWorkerClient } from "./worker/odx-client";
import { useLang, t } from "./i18n";
import { TreeView } from "./components/TreeView";
import { SearchPanel } from "./components/SearchPanel";
import { DetailPanel } from "./components/DetailPanel";

let workerClient: OdxWorkerClient | null = null;

function getWorkerClient(): OdxWorkerClient {
  if (!workerClient) {
    workerClient = new OdxWorkerClient();
  }
  return workerClient;
}

export function App() {
  const { lang, setLang } = useLang();
  const [root, setRoot] = useState<TreeNode | null>(null);
  const [client, setClient] = useState<OdxWorkerClient | null>(null);
  const [selected, setSelected] = useState<TreeNode | null>(null);
  const [compareTarget, setCompareTarget] = useState<TreeNode | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadTime, setLoadTime] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [revealId, setRevealId] = useState<string | null>(null);
  const [revealPath, setRevealPath] = useState<string[] | null>(null);
  const [expandSignal, setExpandSignal] = useState(0);
  const [collapseSignal, setCollapseSignal] = useState(0);
  const treeScrollRef = useRef<HTMLDivElement>(null);

  function clearReveal() {
    setRevealId(null);
    setRevealPath(null);
  }

  function revealNode(nodeId: string, tree: TreeNode | null = root) {
    setRevealId(nodeId);
    setRevealPath(null);
    if (!tree) return;
    const path = getNodePath(tree, nodeId);
    setRevealPath(path);
    if (path) {
      setTimeout(() => clearReveal(), 8000);
    }
  }

  function updateUrl(nodeId: string | null) {
    const params = new URLSearchParams(window.location.search);
    if (nodeId) params.set("node", nodeId); else params.delete("node");
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }

  function onSelect(node: TreeNode) {
    setSelected(node);
    updateUrl(node.id);
    revealNode(node.id);
  }

  function navigateTo(nodeId: string) {
    if (!root) return;
    const n = findNode(root, nodeId);
    if (n) {
      setSelected(n);
      updateUrl(n.id);
      revealNode(n.id);
    }
  }

  function onTreeKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const pane = treeScrollRef.current;
    if (!pane) return;
    const rows = Array.from(pane.querySelectorAll<HTMLElement>(".tree-row"));
    if (rows.length === 0) return;
    e.preventDefault();
    const current = document.activeElement as HTMLElement | null;
    const idx = current ? rows.indexOf(current) : -1;
    const next =
      e.key === "ArrowDown"
        ? rows[idx < 0 ? 0 : Math.min(idx + 1, rows.length - 1)]
        : rows[idx < 0 ? 0 : Math.max(idx - 1, 0)];
    next?.focus();
  }

  async function onFile(file: File) {
    setLoading(true);
    setError(null);
    setSelected(null);
    setCompareTarget(null);
    setFileName(file.name);
    setFileSize(file.size);
    setLoadTime(null);
    const start = performance.now();
    try {
      const wc = getWorkerClient();
      const data = await file.arrayBuffer();
      const result = await wc.load(data);
      setClient(wc);
      setRoot(result.tree);
      setLoadTime(Math.round(performance.now() - start));
      setExpandSignal(0);
      setCollapseSignal(0);
      updateUrl(null);
    } catch (e) {
      setError(formatError(e));
      setRoot(null);
      setClient(null);
      updateUrl(null);
    } finally {
      setLoading(false);
    }
  }

  function onDrop(e: ReactDragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void onFile(f);
  }

  const info = root?.attributes as Record<string, unknown> | undefined;

  return (
    <div
      className="app"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (!e.relatedTarget) setDragging(false); }}
      onDrop={onDrop}
    >
      {/* Topbar */}
      <header className="topbar">
        <div className="topbar-brand">
          <div className="topbar-logo">O</div>
          <h1 className="topbar-title">{t("appTitle", lang)}</h1>
        </div>
        {fileName && (
          <>
            <div className="topbar-divider" />
            <div className="topbar-file">
              <span className="topbar-file-name">{fileName}</span>
              {fileSize != null && <span>· {formatBytes(fileSize)}</span>}
            </div>
          </>
        )}
        <div className="topbar-spacer" />
        <div className="lang-switch">
          <button
            className={`lang-btn${lang === "zh" ? " active" : ""}`}
            onClick={() => setLang("zh")}
          >中文</button>
          <button
            className={`lang-btn${lang === "en" ? " active" : ""}`}
            onClick={() => setLang("en")}
          >EN</button>
        </div>
        <label className="upload-btn">
          {loading ? t("loading", lang) : root ? t("uploadAnother", lang) : t("uploadBtn", lang)}
          <input
            type="file"
            accept=".pdx,.odx,.odx-d,.odx-c,.odx-cs"
            disabled={loading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
              e.target.value = "";
            }}
          />
        </label>
      </header>

      {error && (
        <div className="error" role="alert">
          <span>{error}</span>
          <button className="error-dismiss" aria-label="Dismiss" onClick={() => setError(null)}>×</button>
        </div>
      )}

      {loading && <LoadingBar lang={lang} />}

      {root && info && <StatBar info={info} loadTime={loadTime} lang={lang} />}

      <div className="main">
        <aside className="tree-pane" onKeyDown={onTreeKeyDown}>
          {root ? (
            <SearchPanel
              root={root}
              selectedId={selected?.id ?? null}
              onSelect={onSelect}
            >
              <div className="tree-toolbar">
                <button
                  className="tree-tool-btn"
                  onClick={() => setExpandSignal((n) => n + 1)}
                  title={t("expandAll", lang)}
                >{t("expandAll", lang)}</button>
                <button
                  className="tree-tool-btn"
                  onClick={() => setCollapseSignal((n) => n + 1)}
                  title={t("collapseAll", lang)}
                >{t("collapseAll", lang)}</button>
              </div>
              <div className="tree-scroll" ref={treeScrollRef}>
                <TreeView
                  key={root.id}
                  node={root}
                  selectedId={selected?.id ?? null}
                  onSelect={onSelect}
                  revealId={revealId}
                  revealPath={revealPath}
                  onRevealed={clearReveal}
                  expandSignal={expandSignal}
                  collapseSignal={collapseSignal}
                />
              </div>
            </SearchPanel>
          ) : (
            <div className="placeholder">
              {loading ? t("loading", lang) : t("uploadHint", lang)}
            </div>
          )}
        </aside>
        <section className="detail-pane">
          <DetailPanel
            node={selected}
            client={client}
            onNavigate={navigateTo}
            compareTarget={compareTarget}
            onSetCompareTarget={setCompareTarget}
          />
        </section>
      </div>

      {dragging && <div className="drop-overlay">{t("dropHint", lang)}</div>}
    </div>
  );
}

function LoadingBar({ lang }: { lang: "zh" | "en" }) {
  return (
    <div className="loading-bar">
      <div className="loading-bar-track">
        <div className="loading-bar-fill" />
      </div>
      <span className="loading-bar-text">{t("parsing", lang)}</span>
    </div>
  );
}

function StatBar({ info, loadTime, lang }: { info: Record<string, unknown>; loadTime: number | null; lang: "zh" | "en" }) {
  const chips: [string, unknown][] = [
    [t("statOdxVersion", lang), info.modelVersion],
    [t("statLayers", lang), info.diagLayers],
    [t("statServices", lang), info.services],
  ];
  if (loadTime != null) {
    chips.push([t("statLoadTime", lang), loadTime < 1000 ? `${loadTime}ms` : `${(loadTime / 1000).toFixed(1)}s`]);
  }
  return (
    <div className="stat-bar">
      {chips
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => (
          <div className="stat-chip" key={k}>
            <span className="stat-chip-label">{k}</span>
            <span className="stat-chip-value">{String(v)}</span>
          </div>
        ))}
    </div>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function findNode(root: TreeNode, id: string): TreeNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function getNodePath(root: TreeNode, targetId: string): string[] | null {
  const path: string[] = [];

  function walk(node: TreeNode): boolean {
    path.push(node.id);
    if (node.id === targetId) return true;
    for (const child of node.children) {
      if (walk(child)) return true;
    }
    path.pop();
    return false;
  }

  return walk(root) ? path : null;
}
