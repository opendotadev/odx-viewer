/**
 * Core identity and naming types — mirrors Python's element.py, odxlink.py.
 *
 * Every ODX element carries an optional short name, long name, description, and
 * a unique OdxId (the ID attribute in the XML). These types are the building blocks
 * that every other model object composes.
 */

import {
  optionalChild,
  childText,
  optionalAttr,
  children,
} from "../io/xml-parser";

// ---- OdxDocFragment & OdxId (from odxlink.py) ----

/** The kind of ODX document. */
export type DocType =
  | "CONTAINER"
  | "LAYER"
  | "FLASH"
  | "COMPARAM-SUBSET"
  | "COMPARAM-SPEC"
  | "ECU-CONFIG"
  | "VEHICLE-INFO-SPEC"
  | "MULTIPLE-ECU-JOB-SPEC"
  | "FUNCTION-DICTIONARY";

/** The ODX document fragment an object lives in (scopes ODXLINK resolution). */
export interface OdxDocFragment {
  readonly docName: string;
  readonly docType: DocType;
}

/** The document context carried during XML parsing — the fragments in scope. */
export interface OdxDocContext {
  readonly modelVersion: string | null;
  readonly docFragments: readonly OdxDocFragment[];
}

/** A globally unique ODX identifier (the ID attribute in the XML). */
export interface OdxId {
  readonly localId: string;
  readonly docFragments: readonly OdxDocFragment[];
}

export function odxIdFromAttr(
  el: Element,
  ctx: OdxDocContext,
): OdxId | null {
  const id = optionalAttr(el, "ID");
  if (id === null) return null;
  return { localId: id, docFragments: ctx.docFragments };
}

// ---- Description ----

export interface Description {
  readonly text: string | null;
}

export function descriptionFromElement(parent: Element): Description | null {
  const descEl = optionalChild(parent, "DESC");
  if (!descEl) return null;
  return { text: descEl.textContent?.trim() ?? null };
}

// ---- NamedElement (from element.py NamedElement) ----

export interface NamedElement {
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: Description | null;
}

export function namedElementFromElement(el: Element): NamedElement {
  return {
    shortName: childText(el, "SHORT-NAME") ?? "",
    longName: childText(el, "LONG-NAME"),
    description: descriptionFromElement(el),
  };
}

// ---- IdentifiableElement (from element.py IdentifiableElement) ----

export interface IdentifiableElement extends NamedElement {
  readonly odxId: OdxId | null;
}

export function identifiableElementFromElement(
  el: Element,
  ctx: OdxDocContext,
): IdentifiableElement {
  return {
    ...namedElementFromElement(el),
    odxId: odxIdFromAttr(el, ctx),
  };
}

// ---- OdxLinkRef (from odxlink.py) ----

export interface OdxLinkRef {
  readonly refId: string;
  readonly docFragments: readonly OdxDocFragment[];
}

/**
 * Parse an ODXLINK reference element (any element with ID-REF attribute).
 * The element may optionally carry DOCREF + DOCTYPE to scope the lookup
 * to a specific document fragment.
 */
export function odxLinkRefFromElement(
  el: Element,
  ctx: OdxDocContext,
): OdxLinkRef {
  const refId = optionalAttr(el, "ID-REF") ?? "";
  const docRef = optionalAttr(el, "DOCREF");
  const docType = optionalAttr(el, "DOCTYPE");

  let fragments = ctx.docFragments;
  if (docRef && docType) {
    fragments = [
      ...ctx.docFragments,
      { docName: docRef, docType: docType as DocType },
    ];
  }
  return { refId, docFragments: fragments };
}

// ---- AdminData (lightweight — not needed for core logic) ----

export interface AdminData {
  readonly language: string | null;
}

export function adminDataFromElement(parent: Element): AdminData | null {
  const el = optionalChild(parent, "ADMIN-DATA");
  if (!el) return null;
  return { language: childText(el, "LANGUAGE") };
}

// ---- Special Data Group ----

export interface SpecialDataGroup {
  readonly sdgCaption: string | null;
  readonly values: ReadonlyMap<string, string>;
}

export function specialDataGroupsFromElement(
  parent: Element,
): readonly SpecialDataGroup[] {
  const sdgsEl = optionalChild(parent, "SDGS");
  if (!sdgsEl) return [];
  return children(sdgsEl, "SDG").map((sdg) => {
    const caption = childText(sdg, "SDG-CAPTION") ??
      optionalAttr(optionalChild(sdg, "SDG-CAPTION-REF") ?? sdg, "ID-REF");
    const values = new Map<string, string>();
    for (const sd of children(sdg, "SD")) {
      const key = optionalAttr(sd, "SI") ?? "";
      values.set(key, sd.textContent?.trim() ?? "");
    }
    return { sdgCaption: caption ?? null, values };
  });
}
