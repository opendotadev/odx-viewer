import { useState } from "react";

/**
 * A small "copy to clipboard" button. Shows a transient "copied" state on success so the user gets
 * feedback without a toast system. Falls back silently if the clipboard API is unavailable.
 */
export function CopyButton({
  value,
  label = "copy",
  title,
}: {
  value: string;
  label?: string;
  title?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard blocked (e.g. insecure context) — nothing useful to do, leave the label as-is.
    }
  }

  return (
    <button
      type="button"
      className={`copy-btn${copied ? " copied" : ""}`}
      title={title ?? "Copy to clipboard"}
      aria-label={title ?? "Copy to clipboard"}
      onClick={(e) => {
        e.stopPropagation();
        void onCopy();
      }}
    >
      {copied ? "✓ copied" : label}
    </button>
  );
}
