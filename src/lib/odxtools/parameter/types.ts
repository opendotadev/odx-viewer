/**
 * Parameter types — the typed parameters that live inside requests/responses/structures.
 * Mirrors Python's parameter module.
 */

import type { DopBase } from "../dd/types";

/** Base parameter — every parameter carries at least these. */
export interface Parameter {
  readonly shortName: string;
  readonly longName: string | null;
  readonly parameterType: string;
  readonly semantic: string | null;
  readonly bytePosition: number | null;
  readonly bitPosition: number | null;
  readonly isRequired: boolean;
  readonly isSettable: boolean;

  staticBitLength(): number | null;
}

/** A parameter that references a DOP (VALUE, PHYS-CONST, SYSTEM, etc.). */
export interface ParameterWithDop extends Parameter {
  readonly dop: DopBase | null;
}

/** CODED-CONST — a fixed coded (internal/raw) value, not settable. */
export interface CodedConstParameter extends Parameter {
  readonly parameterType: "CODED-CONST";
  readonly codedValue: unknown;
  readonly diagCodedType: import("../codec/diag-coded-type").DiagCodedType | null;
}

/** VALUE — the primary user-settable parameter. */
export interface ValueParameter extends ParameterWithDop {
  readonly parameterType: "VALUE";
  readonly physicalDefaultValue: unknown | null;
}

/** PHYS-CONST — a fixed physical value, not settable. */
export interface PhysicalConstantParameter extends ParameterWithDop {
  readonly parameterType: "PHYS-CONST";
  readonly physicalConstantValue: unknown;
}

/** NRC-CONST — negative response code constants. */
export interface NrcConstParameter extends Parameter {
  readonly parameterType: "NRC-CONST";
  readonly codedValues: readonly unknown[];
  readonly diagCodedType: import("../codec/diag-coded-type").DiagCodedType | null;
}

/** MATCHING-REQUEST-PARAM — copies a value from the request. */
export interface MatchingRequestParameter extends Parameter {
  readonly parameterType: "MATCHING-REQUEST-PARAM";
  readonly requestBytePos: number | null;
  readonly byteLength: number | null;
}

/** LENGTH-KEY — a parameter whose value drives the length of another. */
export interface LengthKeyParameter extends ParameterWithDop {
  readonly parameterType: "LENGTH-KEY";
}

/** TABLE-KEY — selects a row in a table. */
export interface TableKeyParameter extends Parameter {
  readonly parameterType: "TABLE-KEY";
}

/** TABLE-STRUCT — a table-key's content parameter. */
export interface TableStructParameter extends Parameter {
  readonly parameterType: "TABLE-STRUCT";
  readonly table: () => import("../dd/types").Table | null;
}
