import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { TreeNode } from "../api";
import { getTypeStyle, showDot } from "../typeStyles";

const PAGE_THRESHOLD = 200;
const WINDOW = 200;

interface Props {
  node: TreeNode;
  selectedId: string | null;
  onSelect: (node: TreeNode) => void;
  revealId?: string | null;
  revealPath?: string[] | null;
  onRevealed?: () => void;
  expandSignal?: number;
  collapseSignal?: number;
  depth?: number;
}

export function TreeView({
  node,
  selectedId,
  onSelect,
  revealId,
  revealPath,
  onRevealed,
  expandSignal,
  collapseSignal,
  depth = 0,
}: Props) {
  const [open, setOpen] = useState(depth < 1);
  const [visibleCount, setVisibleCount] = useState(WINDOW);
  const rowRef = useRef<HTMLDivElement>(null);

  const children = node.children;
  const expandable = node.hasChildren || children.length > 0;
  const selected = node.id === selectedId;

  const paginated = children.length > PAGE_THRESHOLD;
  const shownChildren = paginated ? children.slice(0, visibleCount) : children;
  const remaining = children.length - shownChildren.length;

  const style = getTypeStyle(node.type);
  const hasDot = showDot(node.type);
  const isGroup = node.type === "GROUP" || node.type === "ROOT" || node.type === "DATABASE";

  const fixedValue = typeof node.attributes?.fixedValue === "string" ? node.attributes.fixedValue : null;
  const sid = typeof node.attributes?.requestSid === "string"
    ? node.attributes.requestSid
    : fixedValue;

  function setExpanded(next: boolean) {
    if (!expandable) return;
    setOpen(next);
  }

  const isRevealAncestor =
    !!revealId &&
    revealId !== node.id &&
    ((revealPath?.includes(node.id) ?? false) || revealId.startsWith(node.id + "/"));
  const isRevealTarget = !!revealId && revealId === node.id;

  useEffect(() => {
    if (isRevealAncestor && !open) setExpanded(true);
    if (isRevealTarget) {
      rowRef.current?.scrollIntoView({ block: "nearest" });
      rowRef.current?.focus();
      onRevealed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealId, isRevealAncestor, isRevealTarget, open, children.length]);

  useEffect(() => {
    if (!paginated || !revealId) return;
    const idx = children.findIndex(
      (c) => revealId === c.id || revealId.startsWith(c.id + "/"),
    );
    if (idx >= 0 && idx >= visibleCount) {
      setVisibleCount(Math.ceil((idx + 1) / WINDOW) * WINDOW);
    }
  }, [paginated, revealId, children, visibleCount]);

  const prevCollapse = useRef(collapseSignal);
  useEffect(() => {
    if (prevCollapse.current === collapseSignal) return;
    prevCollapse.current = collapseSignal;
    setOpen(false);
    setVisibleCount(WINDOW);
  }, [collapseSignal]);

  const prevExpand = useRef(expandSignal);
  useEffect(() => {
    if (prevExpand.current === expandSignal) return;
    prevExpand.current = expandSignal;
    if (children.length > 0) setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandSignal]);

  function toggle() { setExpanded(!open); }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(node);
    } else if (e.key === "ArrowRight" && expandable && !open) {
      e.preventDefault();
      setExpanded(true);
    } else if (e.key === "ArrowLeft" && expandable && open) {
      e.preventDefault();
      setExpanded(false);
    }
  }

  const tooltip = node.label ? `${node.name} — ${node.label}` : node.name;

  return (
    <div className="tree-node" role={depth === 0 ? "tree" : undefined}>
      <div
        ref={rowRef}
        className={`tree-row${selected ? " selected" : ""}`}
        style={{ paddingLeft: depth * 16 + 8 }}
        role="treeitem"
        aria-selected={selected}
        aria-expanded={expandable ? open : undefined}
        tabIndex={0}
        onClick={() => onSelect(node)}
        onKeyDown={onKeyDown}
        title={tooltip}
      >
        {expandable ? (
          <button
            className="twisty"
            aria-label={open ? "Collapse" : "Expand"}
            onClick={(e) => { e.stopPropagation(); toggle(); }}
          >
            {open ? "▾" : "▸"}
          </button>
        ) : (
          <span className="twisty leaf" aria-hidden="true" />
        )}
        {hasDot && (
          <span className="tree-dot" style={{ background: style.dot }} />
        )}
        <span className={`tree-name ${isGroup ? "tree-name-group" : "tree-name-mono"}`}>
          {node.name}
        </span>
        {fixedValue && !sid && (
          <span className="tree-value" title="Fixed value">= {fixedValue}</span>
        )}
        {sid && (
          <span className="tree-sid">{sid}</span>
        )}
        {node.truncated && <span className="truncated">…truncated</span>}
      </div>
      {open && children.length > 0 && (
        <div role="group">
          {shownChildren.map((child) => (
            <TreeView
              key={child.id}
              node={child}
              selectedId={selectedId}
              onSelect={onSelect}
              revealId={revealId}
              revealPath={revealPath}
              onRevealed={onRevealed}
              expandSignal={expandSignal}
              collapseSignal={collapseSignal}
              depth={depth + 1}
            />
          ))}
          {remaining > 0 && (
            <button
              type="button"
              className="tree-show-more"
              style={{ paddingLeft: (depth + 1) * 16 + 8 }}
              onClick={() => setVisibleCount((n) => n + WINDOW)}
            >
              Show {Math.min(remaining, WINDOW)} more
              <span className="muted"> · {remaining} hidden</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
