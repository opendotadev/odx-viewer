import type { OdxDocFragment } from "../model/types";

/**
 * An ODXLINK reference — an id-based cross-reference resolved against the link database.
 * Mirrors Python's OdxLinkRef.
 */
export interface OdxLinkRef {
  readonly refId: string;
  readonly refDocs: readonly OdxDocFragment[];
}

/**
 * A short-name reference — resolved by walking the enclosing scope's named children.
 * Mirrors Python's SnRef.
 */
export interface ShortNameRef {
  readonly shortName: string;
}
