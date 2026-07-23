/**
 * Main-thread client for the ODX Web Worker.
 *
 * Wraps postMessage/onmessage into a Promise-based API that components can call
 * without knowing they're talking to a worker.
 */

import type { TreeNode, EncodeForm, EncodeResult, DecodeResult, EncodeTarget, DecodeScope } from "../api";
import type { WorkerResponse } from "./odx-worker";

export interface LoadResult {
  tree: TreeNode;
}

export class OdxWorkerClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  constructor() {
    this.worker = new Worker(new URL("./odx-worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const resp = e.data;
      const entry = this.pending.get(resp.id);
      if (!entry) return;
      this.pending.delete(resp.id);
      if (resp.ok) {
        entry.resolve(resp);
      } else {
        entry.reject(new Error(resp.error));
      }
    };
    this.worker.onerror = (e) => {
      for (const [, entry] of this.pending) {
        entry.reject(new Error(e.message || "Worker error"));
      }
      this.pending.clear();
    };
  }

  private rpc(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<WorkerResponse & { ok: true }> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.worker.postMessage({ ...msg, id }, transfer);
    });
  }

  async load(data: ArrayBuffer): Promise<LoadResult> {
    const resp = await this.rpc({ type: "load", data }, [data]);
    if (resp.type !== "loaded") throw new Error("Unexpected response");
    return { tree: resp.tree };
  }

  async buildEncodeForm(serviceId: string): Promise<EncodeForm> {
    const resp = await this.rpc({ type: "encodeForm", serviceId });
    if (resp.type !== "encodeForm") throw new Error("Unexpected response");
    return resp.form;
  }

  async encode(
    serviceId: string,
    values: Record<string, unknown>,
    target: EncodeTarget = "REQUEST",
    responseIndex?: number,
    codedRequest?: string,
  ): Promise<EncodeResult> {
    const resp = await this.rpc({ type: "encode", serviceId, values, target, responseIndex, codedRequest });
    if (resp.type !== "encoded") throw new Error("Unexpected response");
    return resp.result;
  }

  async decode(
    serviceId: string,
    hex: string,
    requestHex?: string,
    scope?: DecodeScope,
  ): Promise<DecodeResult> {
    const resp = await this.rpc({ type: "decode", serviceId, hex, requestHex, scope });
    if (resp.type !== "decoded") throw new Error("Unexpected response");
    return resp.result;
  }

  async search(query: string, limit?: number): Promise<TreeNode[]> {
    const resp = await this.rpc({ type: "search", query, limit });
    if (resp.type !== "searched") throw new Error("Unexpected response");
    return resp.results;
  }

  terminate(): void {
    this.worker.terminate();
    for (const [, entry] of this.pending) {
      entry.reject(new Error("Worker terminated"));
    }
    this.pending.clear();
  }
}
