/**
 * Web Worker that holds the loaded OdxDatabase off the main thread.
 *
 * The OdxDatabase has methods (encode/decode) that can't be serialized via
 * postMessage, so the worker keeps it in memory and exposes an RPC interface.
 * All results are plain JSON-serializable data.
 */

import { readPdx } from "../lib/odxtools/io/pdx-reader";
import { buildTree, searchTree } from "../lib/odx-web/tree-builder";
import { buildEncodeForm, encode, decode } from "../lib/odx-web/codec-service";
import type { OdxDatabase } from "../lib/odxtools/database";
import type { TreeNode, EncodeForm, EncodeResult, DecodeResult, EncodeTarget, DecodeScope } from "../api";

let db: OdxDatabase | null = null;
let tree: TreeNode | null = null;

export type WorkerRequest =
  | { id: number; type: "load"; data: ArrayBuffer }
  | { id: number; type: "encodeForm"; serviceId: string }
  | { id: number; type: "encode"; serviceId: string; values: Record<string, unknown>; target: EncodeTarget; responseIndex?: number; codedRequest?: string }
  | { id: number; type: "decode"; serviceId: string; hex: string; requestHex?: string; scope?: DecodeScope }
  | { id: number; type: "search"; query: string; limit?: number };

export type WorkerResponse =
  | { id: number; ok: true; type: "loaded"; tree: TreeNode }
  | { id: number; ok: true; type: "encodeForm"; form: EncodeForm }
  | { id: number; ok: true; type: "encoded"; result: EncodeResult }
  | { id: number; ok: true; type: "decoded"; result: DecodeResult }
  | { id: number; ok: true; type: "searched"; results: TreeNode[] }
  | { id: number; ok: false; error: string };

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const req = e.data;
  try {
    switch (req.type) {
      case "load": {
        db = await readPdx(req.data);
        tree = buildTree(db);
        const resp: WorkerResponse = { id: req.id, ok: true, type: "loaded", tree };
        self.postMessage(resp);
        break;
      }
      case "encodeForm": {
        if (!db) throw new Error("No database loaded");
        const form = buildEncodeForm(db, req.serviceId);
        const resp: WorkerResponse = { id: req.id, ok: true, type: "encodeForm", form };
        self.postMessage(resp);
        break;
      }
      case "encode": {
        if (!db) throw new Error("No database loaded");
        const result = encode(db, req.serviceId, req.values, req.target, req.responseIndex, req.codedRequest);
        const resp: WorkerResponse = { id: req.id, ok: true, type: "encoded", result };
        self.postMessage(resp);
        break;
      }
      case "decode": {
        if (!db) throw new Error("No database loaded");
        const result = decode(db, req.serviceId, req.hex, req.requestHex, req.scope);
        const resp: WorkerResponse = { id: req.id, ok: true, type: "decoded", result };
        self.postMessage(resp);
        break;
      }
      case "search": {
        if (!tree) throw new Error("No database loaded");
        const results = searchTree(tree, req.query, req.limit);
        const resp: WorkerResponse = { id: req.id, ok: true, type: "searched", results };
        self.postMessage(resp);
        break;
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const resp: WorkerResponse = { id: req.id, ok: false, error: msg };
    self.postMessage(resp);
  }
};
