/**
 * DiagCodedType parsing — the wire-format descriptors.
 * Mirrors Python's diagcodedtype.py + standardlengthtype.py + minmaxlengthtype.py + etc.
 *
 * Parsed from <DIAG-CODED-TYPE> XML elements, dispatched by xsi:type.
 */

import {
  childNumber,
  childText,
  optionalAttr,
  optionalChild,
  xsiType,
} from "../io/xml-parser";
import type { BaseDataType } from "./types";

export type DctCategory =
  | "STANDARD-LENGTH-TYPE"
  | "MIN-MAX-LENGTH-TYPE"
  | "LEADING-LENGTH-INFO-TYPE"
  | "PARAM-LENGTH-INFO-TYPE";

export interface DiagCodedType {
  readonly dctType: DctCategory;
  readonly baseDataType: BaseDataType | null;
  readonly bitLength: number | null;
  readonly bitPosition: number;
  readonly isHighlowByteOrder: boolean;
}

export interface StandardLengthType extends DiagCodedType {
  readonly dctType: "STANDARD-LENGTH-TYPE";
  readonly bitMask: number | null;
}

export interface MinMaxLengthType extends DiagCodedType {
  readonly dctType: "MIN-MAX-LENGTH-TYPE";
  readonly minLength: number;
  readonly maxLength: number | null;
  readonly termination: string;
}

export interface LeadingLengthInfoType extends DiagCodedType {
  readonly dctType: "LEADING-LENGTH-INFO-TYPE";
}

export interface ParamLengthInfoType extends DiagCodedType {
  readonly dctType: "PARAM-LENGTH-INFO-TYPE";
  readonly lengthKeyRef: string | null;
}

export function diagCodedTypeFromElement(
  parent: Element,
): DiagCodedType | null {
  const el = optionalChild(parent, "DIAG-CODED-TYPE");
  if (!el) return null;

  const type = xsiType(el) as DctCategory | null;
  const baseDataType = (optionalAttr(el, "BASE-DATA-TYPE") as BaseDataType) ?? null;
  const bitLength = childNumber(el, "BIT-LENGTH");
  const bitPosition = childNumber(el, "BIT-POSITION") ?? 0;
  const hlRaw = optionalAttr(el, "IS-HIGHLOW-BYTE-ORDER");
  const isHighlowByteOrder = hlRaw !== "false";

  const base: DiagCodedType = {
    dctType: type ?? "STANDARD-LENGTH-TYPE",
    baseDataType,
    bitLength,
    bitPosition,
    isHighlowByteOrder,
  };

  switch (type) {
    case "STANDARD-LENGTH-TYPE": {
      const bitMaskText = childText(el, "BIT-MASK");
      const bitMask = bitMaskText ? parseInt(bitMaskText, 16) : null;
      return { ...base, dctType: "STANDARD-LENGTH-TYPE", bitMask } as StandardLengthType;
    }
    case "MIN-MAX-LENGTH-TYPE": {
      const minLength = childNumber(el, "MIN-LENGTH") ?? 0;
      const maxLength = childNumber(el, "MAX-LENGTH");
      const termination = childText(el, "TERMINATION") ?? "ZERO";
      return { ...base, dctType: "MIN-MAX-LENGTH-TYPE", minLength, maxLength, termination } as MinMaxLengthType;
    }
    case "LEADING-LENGTH-INFO-TYPE":
      return { ...base, dctType: "LEADING-LENGTH-INFO-TYPE" } as LeadingLengthInfoType;
    case "PARAM-LENGTH-INFO-TYPE": {
      const lkRef = optionalChild(el, "LENGTH-KEY-REF");
      const lengthKeyRef = lkRef ? optionalAttr(lkRef, "ID-REF") : null;
      return { ...base, dctType: "PARAM-LENGTH-INFO-TYPE", lengthKeyRef } as ParamLengthInfoType;
    }
    default:
      return base;
  }
}
