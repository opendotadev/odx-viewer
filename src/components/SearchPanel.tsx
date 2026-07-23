import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatError, type TreeNode } from "../api";
import { searchTree } from "../lib/odx-web/tree-builder";
import { useLang, t } from "../i18n";
import { getTypeStyle } from "../typeStyles";

function highlight(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  let at = lower.indexOf(needle, from);
  if (at === -1) return text;
  let key = 0;
  while (at !== -1) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <mark className="search-mark" key={key++}>
        {text.slice(at, at + needle.length)}
      </mark>,
    );
    from = at + needle.length;
    at = lower.indexOf(needle, from);
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

export function matches(text: string | null | undefined, query: string): boolean {
  if (!text) return false;
  return text.toLowerCase().includes(query.trim().toLowerCase());
}

export function owningLayer(id: string): string | null {
  const first = id.split("/")[0];
  return first.startsWith("layer:") ? first.slice("layer:".length) : null;
}

export function SearchPanel({
  root,
  selectedId,
  onSelect,
  children,
}: {
  root: TreeNode;
  selectedId: string | null;
  onSelect: (node: TreeNode) => void;
  children: ReactNode;
}) {
  const { lang } = useLang();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<TreeNode[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const trimmed = q.trim();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!trimmed) {
      setResults(null);
      setError(null);
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        const hits = searchTree(root, trimmed);
        setResults(hits);
        setError(null);
      } catch (e) {
        setError(formatError(e));
        setResults([]);
      }
    }, 100);
    return () => window.clearTimeout(timer);
  }, [root, trimmed]);

  useEffect(() => { setActiveIndex(-1); }, [trimmed, results]);

  useEffect(() => {
    if (activeIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-hit-index="${activeIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") { setQ(""); return; }
    const count = results?.length ?? 0;
    if (e.key === "ArrowDown") {
      if (count === 0) return;
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % count);
    } else if (e.key === "ArrowUp") {
      if (count === 0) return;
      e.preventDefault();
      setActiveIndex((i) => (i <= 0 ? count - 1 : i - 1));
    } else if (e.key === "Enter") {
      if (results && activeIndex >= 0 && activeIndex < count) {
        e.preventDefault();
        selectHit(results[activeIndex]);
      }
    }
  }

  function selectHit(node: TreeNode) {
    onSelect(node);
    setQ("");
  }

  const activeId = activeIndex >= 0 && results ? `search-hit-${activeIndex}` : undefined;

  return (
    <div className="search-wrap">
      <div className="search-box-wrap">
        <div className="search-box">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input
            type="search"
            value={q}
            spellCheck={false}
            placeholder={t("searchPlaceholder", lang)}
            aria-label="Search nodes"
            role="combobox"
            aria-expanded={!!trimmed && !!results}
            aria-controls="search-results-list"
            aria-activedescendant={activeId}
            autoComplete="off"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onInputKeyDown}
          />
          {q && (
            <button className="search-clear" aria-label="Clear search" onClick={() => setQ("")}>×</button>
          )}
        </div>
      </div>

      {trimmed ? (
        <div className="search-results">
          {error && <div className="tree-error" style={{ padding: "0 2px 8px" }}>{error}</div>}
          {results && !error && (
            <div className="search-status">
              {results.length === 0
                ? `${t("noMatches", lang)} "${trimmed}"`
                : `${results.length} ${results.length === 1 ? t("matchSingular", lang) : t("matches", lang)}`}
            </div>
          )}
          <div className="search-hits" id="search-results-list" role="listbox" ref={listRef}>
            {results?.map((n, i) => {
              const layer = owningLayer(n.id);
              const showLabel = !!n.label && matches(n.label, trimmed) && !matches(n.name, trimmed);
              const fixedValue =
                typeof n.attributes?.fixedValue === "string"
                  ? n.attributes.fixedValue
                  : typeof n.attributes?.requestSid === "string"
                    ? n.attributes.requestSid
                    : null;
              const showValue = !!fixedValue && matches(fixedValue, trimmed) && !matches(n.name, trimmed) && !showLabel;
              const typeStyle = getTypeStyle(n.type);

              const breadcrumbParts: string[] = [];
              const segments = n.id.split("/");
              for (let j = 0; j < segments.length - 1; j++) {
                const seg = segments[j];
                const colon = seg.indexOf(":");
                breadcrumbParts.push(colon >= 0 ? seg.slice(colon + 1) : seg);
              }
              const breadcrumb = breadcrumbParts.join(" › ");

              return (
                <button
                  key={n.id}
                  id={`search-hit-${i}`}
                  data-hit-index={i}
                  role="option"
                  aria-selected={i === activeIndex}
                  className={`search-hit${n.id === selectedId ? " selected" : ""}${i === activeIndex ? " active" : ""}`}
                  title={n.label ? `${n.name} — ${n.label}` : n.name}
                  onMouseMove={() => setActiveIndex(i)}
                  onClick={() => selectHit(n)}
                >
                  <div className="search-hit-top">
                    <span className="search-hit-dot" style={{ background: typeStyle.dot }} />
                    <span className="search-hit-name">{highlight(n.name, trimmed)}</span>
                    {showValue && (
                      <span className="search-hit-sid">= {highlight(fixedValue!, trimmed)}</span>
                    )}
                    {!showValue && fixedValue && (
                      <span className="search-hit-sid">{fixedValue}</span>
                    )}
                  </div>
                  {showLabel && (
                    <div className="search-hit-breadcrumb">{highlight(n.label!, trimmed)}</div>
                  )}
                  {breadcrumb && !showLabel && (
                    <div className="search-hit-breadcrumb">{layer ? `${layer} › ` : ""}{breadcrumb}</div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
