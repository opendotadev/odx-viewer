import { downloadJson } from "../download";

/**
 * A small "download JSON" button styled like {@link CopyButton}. Serializes {@code data} to
 * pretty-printed JSON and triggers a client-side download as {@code filename} (a ".json" suffix is
 * added if missing). Used wherever the UI offers to export a node, a decode result or an encode.
 */
export function DownloadButton({
  filename,
  data,
  label = "download JSON",
  title,
}: {
  filename: string;
  data: unknown;
  label?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      className="copy-btn"
      title={title ?? "Download as JSON"}
      aria-label={title ?? "Download as JSON"}
      onClick={(e) => {
        e.stopPropagation();
        downloadJson(filename, data);
      }}
    >
      {label}
    </button>
  );
}
