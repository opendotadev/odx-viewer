/**
 * Diag data dictionary types — DOPs, structures, multiplexers, fields, tables, units.
 * Mirrors Python's dd module.
 *
 * These are stub interfaces for the skeleton; each will be fleshed out with parsing
 * and codec implementation in later phases.
 */

import type { BaseDataType, PhysicalType, DctType } from "../codec/types";
import type { CompuMethod } from "../compumethod/compu-method";
import type { OdxId } from "../model/types";
import type { Parameter } from "../parameter/types";

export interface Unit {
  readonly shortName: string;
  readonly displayName: string | null;
}

/** The base of all DOP types (simple, structure, mux, field, dtc-dop, env-data). */
export interface DopBase {
  readonly odxId: OdxId | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly dopType: string;
}

/** A simple data-object property: the codec triple (diag-coded-type + physical-type + compu-method). */
export interface DataObjectProperty extends DopBase {
  readonly dopType: "DOP";
  readonly diagCodedType: DiagCodedType | null;
  readonly physicalType: PhysicalType | null;
  readonly compuMethod: CompuMethod | null;
  readonly unit: Unit | null;
}

/** The diag-coded-type descriptor (how the value is placed on the wire). */
export interface DiagCodedType {
  readonly dctType: DctType;
  readonly baseDataType: BaseDataType | null;
  readonly bitLength: number | null;
  readonly bitPosition: number;
  readonly isHighlowByteOrder: boolean;
}

/** A basic structure (request, response, or standalone) — an ordered list of parameters. */
export interface BasicStructure extends DopBase {
  readonly dopType: "STRUCTURE";
  readonly parameters: readonly Parameter[];
  readonly byteSize: number | null;
}

/** A named structure (extends BasicStructure, used as a DOP target). */
export interface Structure extends BasicStructure {}

/** A multiplexer — a switch key that selects one of several case structures. */
export interface Multiplexer extends DopBase {
  readonly dopType: "MULTIPLEXER";
  readonly switchKey: MultiplexerSwitchKey | null;
  readonly cases: readonly MultiplexerCase[];
  readonly defaultCase: MultiplexerDefaultCase | null;
  readonly bytePosition: number | null;
  readonly isVisible: boolean;
}

export interface MultiplexerSwitchKey {
  readonly dop: DataObjectProperty | null;
}

export interface MultiplexerCase {
  readonly shortName: string;
  readonly longName: string | null;
  readonly structure: Structure | null;
}

export interface MultiplexerDefaultCase {
  readonly shortName: string;
  readonly longName: string | null;
  readonly structure: Structure | null;
}

/** A field — a repeated (list of) structure. */
export interface Field extends DopBase {
  readonly dopType: "FIELD";
  readonly structure: BasicStructure | null;
}

/** A static field (fixed item count). */
export interface StaticField extends Field {
  readonly fixedNumberOfItems: number | null;
}

/** A DTC-DOP — holds a list of diagnostic trouble codes. */
export interface DtcDop extends DopBase {
  readonly dopType: "DTC-DOP";
  readonly diagCodedType: DiagCodedType | null;
  readonly physicalType: PhysicalType | null;
  readonly compuMethod: CompuMethod | null;
  readonly dtcs: readonly DiagnosticTroubleCode[];
  readonly isVisible: boolean;
}

export interface DiagnosticTroubleCode {
  readonly shortName: string;
  readonly troubleCode: number;
  readonly displayTroubleCode: string | null;
  readonly text: string | null;
  readonly level: number | null;
  readonly isTemporary: boolean;
}

/** A table — rows of key → structure/DOP mappings. */
export interface Table extends DopBase {
  readonly dopType: "TABLE";
  readonly keyDop: DataObjectProperty | null;
  readonly tableRows: readonly TableRow[];
}

export interface TableRow {
  readonly shortName: string;
  readonly longName: string | null;
  readonly key: string | null;
  readonly semantic: string | null;
  readonly structure: Structure | null;
  readonly dop: DopBase | null;
}

/** The diag data dictionary spec — the container for all DOPs in a layer. */
export interface DiagDataDictionarySpec {
  readonly dataObjectProps: readonly DataObjectProperty[];
  readonly structures: readonly Structure[];
  readonly dtcDops: readonly DtcDop[];
  readonly tables: readonly Table[];
}
