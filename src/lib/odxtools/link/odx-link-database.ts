import type { OdxId, OdxLinkRef } from "../model/types";

/**
 * The database-wide registry of ODXLINK-resolvable objects.
 * Mirrors Python's OdxLinkDatabase.
 *
 * Objects are partitioned by OdxDocFragment; a ref is resolved by trying its
 * fragments innermost-first, so a layer-scoped object is preferred over its container.
 */
export class OdxLinkDatabase {
  private readonly store = new Map<string, Map<string, unknown>>();

  register(odxId: OdxId, obj: unknown): void {
    for (const frag of odxId.docFragments) {
      let bucket = this.store.get(frag.docName);
      if (!bucket) {
        bucket = new Map();
        this.store.set(frag.docName, bucket);
      }
      bucket.set(odxId.localId, obj);
    }
  }

  resolve<T>(ref: OdxLinkRef): T | undefined {
    for (let i = ref.docFragments.length - 1; i >= 0; i--) {
      const frag = ref.docFragments[i];
      const bucket = this.store.get(frag.docName);
      if (bucket) {
        const obj = bucket.get(ref.refId);
        if (obj !== undefined) {
          return obj as T;
        }
      }
    }
    return undefined;
  }
}
