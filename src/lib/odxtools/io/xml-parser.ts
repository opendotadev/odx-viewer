/**
 * XML parsing helpers — wraps DOMParser with convenience functions
 * for reading ODX element patterns (required/optional children, text, attributes).
 *
 * Uses the native DOMParser on the main thread and @xmldom/xmldom in Web Workers
 * (where the native DOMParser is not available).
 *
 * Mirrors the role of Python's ElementTree / Java's OdxElement wrapper.
 */

import { DOMParser as XmlDomParser } from "@xmldom/xmldom";

const Parser: typeof DOMParser =
  typeof DOMParser !== "undefined" ? DOMParser : (XmlDomParser as unknown as typeof DOMParser);

/** Parse an XML string into a Document. */
export function parseXml(xml: string): Document {
  const parser = new Parser();
  const doc = parser.parseFromString(xml, "text/xml");
  const err = doc.querySelector?.("parsererror");
  if (err) {
    throw new Error(`XML parse error: ${err.textContent}`);
  }
  return doc;
}

/** Get a required child element by tag name, throwing if absent. */
export function requiredChild(parent: Element, tagName: string): Element {
  const child = findChild(parent, tagName);
  if (!child) {
    throw new Error(
      `Required child <${tagName}> not found in <${parent.tagName}>`,
    );
  }
  return child;
}

/** Get an optional child element by tag name. */
export function optionalChild(
  parent: Element,
  tagName: string,
): Element | null {
  return findChild(parent, tagName);
}

/** Get all direct children with a given tag name (case-insensitive). */
export function children(parent: Element, tagName: string): Element[] {
  const upper = tagName.toUpperCase();
  const result: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    if (parent.children[i].tagName.toUpperCase() === upper) {
      result.push(parent.children[i]);
    }
  }
  return result;
}

/** Read the text content of a child element, or null if absent. */
export function childText(parent: Element, tagName: string): string | null {
  const child = optionalChild(parent, tagName);
  return child?.textContent?.trim() ?? null;
}

/** Read a child element's text as a number, or null. */
export function childNumber(parent: Element, tagName: string): number | null {
  const text = childText(parent, tagName);
  if (text === null) return null;
  const n = Number(text);
  return Number.isNaN(n) ? null : n;
}

/** Read a required attribute. */
export function requiredAttr(el: Element, name: string): string {
  const value = el.getAttribute(name);
  if (value === null) {
    throw new Error(`Required attribute '${name}' missing on <${el.tagName}>`);
  }
  return value;
}

/** Read an optional attribute. */
export function optionalAttr(el: Element, name: string): string | null {
  return el.getAttribute(name);
}

/**
 * Read the xsi:type attribute — ODX uses this to discriminate polymorphic elements
 * (parameters, diag-coded-types, etc.).
 */
export function xsiType(el: Element): string | null {
  return (
    el.getAttributeNS("http://www.w3.org/2001/XMLSchema-instance", "type") ??
    el.getAttribute("xsi:type")
  );
}

/** Read all direct child elements (regardless of tag). */
export function allChildren(parent: Element): Element[] {
  return Array.from(parent.children);
}

/**
 * Find a direct child by tag name (case-insensitive match).
 * Using manual iteration instead of :scope > TAG because ODX tag names
 * are uppercase and DOMParser for XML is case-sensitive.
 */
function findChild(parent: Element, tagName: string): Element | null {
  const upper = tagName.toUpperCase();
  for (let i = 0; i < parent.children.length; i++) {
    if (parent.children[i].tagName.toUpperCase() === upper) {
      return parent.children[i];
    }
  }
  return null;
}
