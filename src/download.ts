/**
 * Serializes {@code data} as pretty-printed JSON and triggers a browser download of it as
 * {@code filename}. Everything stays client-side: a Blob is wrapped in an object URL, a temporary
 * {@code <a download>} is clicked, and the URL is revoked afterwards so it isn't leaked.
 */
export function downloadJson(filename: string, data: unknown): void {
  const text = JSON.stringify(data, null, 2);
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".json") ? filename : `${filename}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the click has been dispatched so the download isn't cancelled mid-flight.
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Turns an arbitrary node name into a safe-ish download filename stem: collapses anything that isn't
 * a word character, dash or dot into underscores, so "Do Flip!" becomes "Do_Flip_".
 */
export function safeFilename(name: string, fallback = "export"): string {
  const cleaned = name.trim().replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}
