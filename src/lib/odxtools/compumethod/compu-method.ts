/**
 * Computation methods — internal (coded) ↔ physical value conversion.
 * Mirrors Python's compumethods/ package.
 *
 * Parsed from <COMPU-METHOD> XML elements inside DATA-OBJECT-PROPs.
 */

import {
  optionalChild,
  childText,
  childNumber,
  children,
} from "../io/xml-parser";

export type CompuCategory =
  | "IDENTICAL"
  | "LINEAR"
  | "SCALE-LINEAR"
  | "TEXTTABLE"
  | "COMPUCODE"
  | "TAB-INTP"
  | "RAT-FUNC"
  | "SCALE-RAT-FUNC";

export type IntervalType = "CLOSED" | "OPEN" | "INFINITE";

export interface Limit {
  readonly value: number | null;
  readonly intervalType: IntervalType;
}

export interface CompuConst {
  readonly vt: string | null;
  readonly value: number | null;
}

export interface CompuRationalCoeffs {
  readonly numerators: readonly number[];
  readonly denominators: readonly number[];
}

export interface CompuScale {
  readonly lowerLimit: Limit | null;
  readonly upperLimit: Limit | null;
  readonly compuConst: CompuConst | null;
  readonly compuRationalCoeffs: CompuRationalCoeffs | null;
}

export interface CompuInternalToPhys {
  readonly compuScales: readonly CompuScale[];
  readonly progCode: string | null;
}

export interface CompuMethod {
  readonly category: CompuCategory;
  readonly compuInternalToPhys: CompuInternalToPhys | null;
  readonly compuPhysToInternal: CompuInternalToPhys | null;
}

export interface LinearSegment {
  readonly factor: number;
  readonly offset: number;
  readonly denominator: number;
  readonly physicalLowerLimit: Limit | null;
  readonly physicalUpperLimit: Limit | null;
}

export interface LinearCompuMethod extends CompuMethod {
  readonly category: "LINEAR";
  readonly segment: LinearSegment;
}

export interface TexttableCompuMethod extends CompuMethod {
  readonly category: "TEXTTABLE";
}

export interface IdenticalCompuMethod extends CompuMethod {
  readonly category: "IDENTICAL";
}

// ---- Parsing ----

function parseLimit(el: Element | null): Limit | null {
  if (!el) return null;
  const typeAttr = el.getAttribute("INTERVAL-TYPE");
  const intervalType: IntervalType =
    typeAttr === "OPEN" ? "OPEN" : typeAttr === "INFINITE" ? "INFINITE" : "CLOSED";
  const text = el.textContent?.trim() ?? null;
  const value = text !== null && text !== "" ? Number(text) : null;
  return { value: Number.isNaN(value) ? null : value, intervalType };
}

function parseCompuConst(el: Element | null): CompuConst | null {
  if (!el) return null;
  const vt = childText(el, "VT");
  const v = childNumber(el, "V");
  return { vt, value: v };
}

function parseCompuRationalCoeffs(
  el: Element | null,
): CompuRationalCoeffs | null {
  if (!el) return null;
  const nums = children(optionalChild(el, "COMPU-NUMERATOR") ?? el, "V").map(
    (v) => Number(v.textContent?.trim() ?? "0"),
  );
  const dens = children(optionalChild(el, "COMPU-DENOMINATOR") ?? el, "V").map(
    (v) => Number(v.textContent?.trim() ?? "1"),
  );
  return { numerators: nums, denominators: dens };
}

function parseCompuScale(el: Element): CompuScale {
  return {
    lowerLimit: parseLimit(optionalChild(el, "LOWER-LIMIT")),
    upperLimit: parseLimit(optionalChild(el, "UPPER-LIMIT")),
    compuConst: parseCompuConst(optionalChild(el, "COMPU-CONST")),
    compuRationalCoeffs: parseCompuRationalCoeffs(
      optionalChild(el, "COMPU-RATIONAL-COEFFS"),
    ),
  };
}

function parseCompuInternalToPhys(
  el: Element | null,
): CompuInternalToPhys | null {
  if (!el) return null;
  const scalesEl = optionalChild(el, "COMPU-SCALES");
  const scales = scalesEl ? children(scalesEl, "COMPU-SCALE").map(parseCompuScale) : [];
  const progCode = childText(el, "PROG-CODE");
  return { compuScales: scales, progCode };
}

export function compuMethodFromElement(parent: Element): CompuMethod | null {
  const el = optionalChild(parent, "COMPU-METHOD");
  if (!el) return null;

  const categoryText = childText(el, "CATEGORY") ?? "IDENTICAL";
  const category = categoryText as CompuCategory;
  const compuInternalToPhys = parseCompuInternalToPhys(
    optionalChild(el, "COMPU-INTERNAL-TO-PHYS"),
  );
  const compuPhysToInternal = parseCompuInternalToPhys(
    optionalChild(el, "COMPU-PHYS-TO-INTERNAL"),
  );

  const base: CompuMethod = { category, compuInternalToPhys, compuPhysToInternal };

  if (category === "LINEAR") {
    const scales = compuInternalToPhys?.compuScales ?? [];
    const scale = scales[0];
    const coeffs = scale?.compuRationalCoeffs;
    const nums = coeffs?.numerators ?? [0, 1];
    const dens = coeffs?.denominators ?? [1];
    const segment: LinearSegment = {
      offset: nums[0] ?? 0,
      factor: nums[1] ?? 1,
      denominator: dens[0] ?? 1,
      physicalLowerLimit: scale?.lowerLimit ?? null,
      physicalUpperLimit: scale?.upperLimit ?? null,
    };
    return { ...base, category: "LINEAR", segment } as LinearCompuMethod;
  }

  return base;
}
