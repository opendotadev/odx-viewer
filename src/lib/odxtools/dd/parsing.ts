/**
 * Diag data dictionary parsing — DOPs, structures, multiplexers, fields, tables, units.
 * Mirrors Python's dataobjectproperty.py, structure.py, multiplexer.py, etc.
 *
 * All parsed from the <DIAG-DATA-DICTIONARY-SPEC> XML element.
 */

import {
  children,
  childText,
  childNumber,
  optionalChild,
  optionalAttr,
  xsiType,
  requiredChild,
} from "../io/xml-parser";
import {
  identifiableElementFromElement,
  namedElementFromElement,
  odxLinkRefFromElement,
  type OdxDocContext,
  type OdxLinkRef,
} from "../model/types";
import {
  compuMethodFromElement,
  type CompuMethod,
} from "../compumethod/compu-method";
import {
  diagCodedTypeFromElement,
  type DiagCodedType,
} from "../codec/diag-coded-type";
import type { BaseDataType, Radix } from "../codec/types";

// ---- Physical Type ----

export interface PhysicalType {
  readonly baseDataType: BaseDataType | null;
  readonly displayRadix: Radix | null;
  readonly precision: number | null;
}

function physicalTypeFromElement(parent: Element): PhysicalType | null {
  const el = optionalChild(parent, "PHYSICAL-TYPE");
  if (!el) return null;
  return {
    baseDataType: (optionalAttr(el, "BASE-DATA-TYPE") as BaseDataType) ?? null,
    displayRadix: (optionalAttr(el, "DISPLAY-RADIX") as Radix) ?? null,
    precision: childNumber(el, "PRECISION"),
  };
}

// ---- Unit ----

export interface Unit {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly displayName: string | null;
  readonly factorSiToUnit: number | null;
  readonly offsetSiToUnit: number | null;
  readonly physicalDimensionRef: OdxLinkRef | null;
}

function unitFromElement(el: Element, ctx: OdxDocContext): Unit {
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: childText(el, "SHORT-NAME") ?? "",
    longName: childText(el, "LONG-NAME"),
    displayName: childText(el, "DISPLAY-NAME"),
    factorSiToUnit: childNumber(el, "FACTOR-SI-TO-UNIT"),
    offsetSiToUnit: childNumber(el, "OFFSET-SI-TO-UNIT"),
    physicalDimensionRef: optionalChild(el, "PHYSICAL-DIMENSION-REF")
      ? odxLinkRefFromElement(requiredChild(el, "PHYSICAL-DIMENSION-REF"), ctx)
      : null,
  };
}

// ---- Data Object Property ----

export interface DataObjectProperty {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: string | null;
  readonly diagCodedType: DiagCodedType | null;
  readonly physicalType: PhysicalType | null;
  readonly compuMethod: CompuMethod | null;
  readonly unitRef: OdxLinkRef | null;
  // Resolved in Phase 2:
  unit: Unit | null;
}

function dopFromElement(el: Element, ctx: OdxDocContext): DataObjectProperty {
  const named = identifiableElementFromElement(el, ctx);
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    description: named.description?.text ?? null,
    diagCodedType: diagCodedTypeFromElement(el),
    physicalType: physicalTypeFromElement(el),
    compuMethod: compuMethodFromElement(el),
    unitRef: optionalChild(el, "UNIT-REF")
      ? odxLinkRefFromElement(requiredChild(el, "UNIT-REF"), ctx)
      : null,
    unit: null,
  };
}

// ---- Parameter (parsed from PARAMS elements) ----

export interface RawParameter {
  readonly parameterType: string;
  readonly shortName: string;
  readonly longName: string | null;
  readonly semantic: string | null;
  readonly bytePosition: number | null;
  readonly bitPosition: number | null;
  readonly codedValue: number | null;
  readonly physicalDefaultValue: string | null;
  readonly physicalConstantValue: string | null;
  readonly codedValues: readonly number[];
  readonly dopRef: OdxLinkRef | null;
  readonly diagCodedType: DiagCodedType | null;
  readonly requestBytePos: number | null;
  readonly byteLength: number | null;
  readonly tableKeyRef: OdxLinkRef | null;
  readonly tableRef: OdxLinkRef | null;
  readonly tableRowRef: OdxLinkRef | null;
  readonly lengthKeyRef: OdxLinkRef | null;
  readonly bitLength: number | null;
}

function parameterFromElement(el: Element, ctx: OdxDocContext): RawParameter {
  const parameterType = xsiType(el) ?? "VALUE";
  const named = namedElementFromElement(el);

  let codedValues: number[] = [];
  const codedValsEl = optionalChild(el, "CODED-VALUES");
  if (codedValsEl) {
    codedValues = children(codedValsEl, "CODED-VALUE").map(
      (v) => Number(v.textContent?.trim() ?? "0"),
    );
  }

  return {
    parameterType,
    shortName: named.shortName,
    longName: named.longName,
    semantic: optionalAttr(el, "SEMANTIC"),
    bytePosition: childNumber(el, "BYTE-POSITION"),
    bitPosition: childNumber(el, "BIT-POSITION"),
    codedValue: childNumber(el, "CODED-VALUE"),
    physicalDefaultValue: childText(el, "PHYSICAL-DEFAULT-VALUE"),
    physicalConstantValue: childText(el, "PHYSICAL-CONSTANT-VALUE"),
    codedValues,
    dopRef: optionalChild(el, "DOP-REF")
      ? odxLinkRefFromElement(requiredChild(el, "DOP-REF"), ctx)
      : null,
    diagCodedType: diagCodedTypeFromElement(el),
    requestBytePos: childNumber(el, "REQUEST-BYTE-POS"),
    byteLength: childNumber(el, "BYTE-LENGTH"),
    tableKeyRef: optionalChild(el, "TABLE-KEY-REF")
      ? odxLinkRefFromElement(requiredChild(el, "TABLE-KEY-REF"), ctx)
      : null,
    tableRef: optionalChild(el, "TABLE-REF")
      ? odxLinkRefFromElement(requiredChild(el, "TABLE-REF"), ctx)
      : null,
    tableRowRef: optionalChild(el, "TABLE-ROW-REF")
      ? odxLinkRefFromElement(requiredChild(el, "TABLE-ROW-REF"), ctx)
      : null,
    lengthKeyRef: optionalChild(el, "LENGTH-KEY-REF")
      ? odxLinkRefFromElement(requiredChild(el, "LENGTH-KEY-REF"), ctx)
      : null,
    bitLength: childNumber(el, "BIT-LENGTH"),
  };
}

export function parametersFromElement(
  parent: Element,
  ctx: OdxDocContext,
): readonly RawParameter[] {
  const paramsEl = optionalChild(parent, "PARAMS");
  if (!paramsEl) return [];
  return children(paramsEl, "PARAM").map((el) => parameterFromElement(el, ctx));
}

// ---- Structure ----

export interface RawStructure {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: string | null;
  readonly byteSize: number | null;
  readonly parameters: readonly RawParameter[];
}

function structureFromElement(el: Element, ctx: OdxDocContext): RawStructure {
  const named = identifiableElementFromElement(el, ctx);
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    description: named.description?.text ?? null,
    byteSize: childNumber(el, "BYTE-SIZE"),
    parameters: parametersFromElement(el, ctx),
  };
}

// ---- Multiplexer ----

export interface RawMultiplexerCase {
  readonly shortName: string;
  readonly longName: string | null;
  readonly lowerLimit: string | null;
  readonly upperLimit: string | null;
  readonly structureRef: OdxLinkRef | null;
}

export interface RawMultiplexer {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly bytePosition: number | null;
  readonly switchKeyRef: OdxLinkRef | null;
  readonly switchKeyDopRef: OdxLinkRef | null;
  readonly cases: readonly RawMultiplexerCase[];
  readonly defaultCase: RawMultiplexerCase | null;
  readonly isVisible: boolean;
}

function multiplexerCaseFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawMultiplexerCase {
  const named = namedElementFromElement(el);
  return {
    shortName: named.shortName,
    longName: named.longName,
    lowerLimit: childText(el, "LOWER-LIMIT"),
    upperLimit: childText(el, "UPPER-LIMIT"),
    structureRef: optionalChild(el, "STRUCTURE-REF")
      ? odxLinkRefFromElement(requiredChild(el, "STRUCTURE-REF"), ctx)
      : null,
  };
}

function multiplexerFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawMultiplexer {
  const named = identifiableElementFromElement(el, ctx);
  const switchKeyEl = optionalChild(el, "SWITCH-KEY");

  const casesEl = optionalChild(el, "CASES");
  const cases = casesEl
    ? children(casesEl, "CASE").map((c) => multiplexerCaseFromElement(c, ctx))
    : [];
  const defaultCaseEl = optionalChild(el, "DEFAULT-CASE");

  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    bytePosition: childNumber(el, "BYTE-POSITION"),
    switchKeyRef: switchKeyEl && optionalChild(switchKeyEl, "DOP-BASE-REF")
      ? odxLinkRefFromElement(requiredChild(switchKeyEl, "DOP-BASE-REF"), ctx)
      : null,
    switchKeyDopRef: switchKeyEl && optionalChild(switchKeyEl, "DOP-REF")
      ? odxLinkRefFromElement(requiredChild(switchKeyEl, "DOP-REF"), ctx)
      : null,
    cases,
    defaultCase: defaultCaseEl ? multiplexerCaseFromElement(defaultCaseEl, ctx) : null,
    isVisible: optionalAttr(el, "IS-VISIBLE") !== "false",
  };
}

// ---- Field ----

export interface RawField {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly fieldType: string;
  readonly structureRef: OdxLinkRef | null;
  readonly envDataDescRef: OdxLinkRef | null;
  readonly fixedNumberOfItems: number | null;
  readonly minNumberOfItems: number | null;
  readonly maxNumberOfItems: number | null;
}

function fieldFromElement(el: Element, ctx: OdxDocContext): RawField {
  const named = identifiableElementFromElement(el, ctx);
  const type = xsiType(el) ?? "STATIC-FIELD";
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    fieldType: type,
    structureRef: optionalChild(el, "BASIC-STRUCTURE-REF")
      ? odxLinkRefFromElement(requiredChild(el, "BASIC-STRUCTURE-REF"), ctx)
      : null,
    envDataDescRef: optionalChild(el, "ENV-DATA-DESC-REF")
      ? odxLinkRefFromElement(requiredChild(el, "ENV-DATA-DESC-REF"), ctx)
      : null,
    fixedNumberOfItems: childNumber(el, "FIXED-NUMBER-OF-ITEMS"),
    minNumberOfItems: childNumber(el, "MIN-NUMBER-OF-ITEMS"),
    maxNumberOfItems: childNumber(el, "MAX-NUMBER-OF-ITEMS"),
  };
}

// ---- DTC DOP ----

export interface RawDiagnosticTroubleCode {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly troubleCode: number;
  readonly displayTroubleCode: string | null;
  readonly text: string | null;
  readonly level: number | null;
  readonly isTemporary: boolean;
}

export interface RawDtcDop {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly diagCodedType: DiagCodedType | null;
  readonly physicalType: PhysicalType | null;
  readonly compuMethod: CompuMethod | null;
  readonly dtcs: readonly RawDiagnosticTroubleCode[];
  readonly isVisible: boolean;
  readonly linkedDtcDopRefs: readonly OdxLinkRef[];
}

function dtcFromElement(el: Element): RawDiagnosticTroubleCode {
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: childText(el, "SHORT-NAME") ?? "",
    troubleCode: childNumber(el, "TROUBLE-CODE") ?? 0,
    displayTroubleCode: childText(el, "DISPLAY-TROUBLE-CODE"),
    text: childText(el, "TEXT"),
    level: childNumber(el, "LEVEL"),
    isTemporary: childText(el, "IS-TEMPORARY") === "true",
  };
}

function dtcDopFromElement(el: Element, ctx: OdxDocContext): RawDtcDop {
  const named = identifiableElementFromElement(el, ctx);
  const dtcsEl = optionalChild(el, "DTCS");
  const linkedEl = optionalChild(el, "LINKED-DTC-DOPS");

  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    diagCodedType: diagCodedTypeFromElement(el),
    physicalType: physicalTypeFromElement(el),
    compuMethod: compuMethodFromElement(el),
    dtcs: dtcsEl ? children(dtcsEl, "DTC").map(dtcFromElement) : [],
    isVisible: optionalAttr(el, "IS-VISIBLE") !== "false",
    linkedDtcDopRefs: linkedEl
      ? children(linkedEl, "LINKED-DTC-DOP").map((r) => {
          const ref = optionalChild(r, "DTC-DOP-REF");
          return ref ? odxLinkRefFromElement(ref, ctx) : { refId: "", docFragments: ctx.docFragments };
        })
      : [],
  };
}

// ---- Table ----

export interface RawTableRow {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: string | null;
  readonly key: string | null;
  readonly semantic: string | null;
  readonly structureRef: OdxLinkRef | null;
  readonly dopRef: OdxLinkRef | null;
}

export interface RawTable {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly semantic: string | null;
  readonly keyDopRef: OdxLinkRef | null;
  readonly tableRows: readonly RawTableRow[];
}

function tableRowFromElement(el: Element, ctx: OdxDocContext): RawTableRow {
  const named = identifiableElementFromElement(el, ctx);
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    description: named.description?.text ?? null,
    key: childText(el, "KEY"),
    semantic: optionalAttr(el, "SEMANTIC"),
    structureRef: optionalChild(el, "STRUCTURE-REF")
      ? odxLinkRefFromElement(requiredChild(el, "STRUCTURE-REF"), ctx)
      : null,
    dopRef: optionalChild(el, "DOP-REF")
      ? odxLinkRefFromElement(requiredChild(el, "DOP-REF"), ctx)
      : null,
  };
}

function tableFromElement(el: Element, ctx: OdxDocContext): RawTable {
  const named = identifiableElementFromElement(el, ctx);
  const rowsEl = children(el, "TABLE-ROW");

  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    semantic: optionalAttr(el, "SEMANTIC"),
    keyDopRef: optionalChild(el, "KEY-DOP-REF")
      ? odxLinkRefFromElement(requiredChild(el, "KEY-DOP-REF"), ctx)
      : null,
    tableRows: rowsEl.map((r) => tableRowFromElement(r, ctx)),
  };
}

// ---- Environment Data ----

export interface RawEnvironmentData {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly parameters: readonly RawParameter[];
}

function environmentDataFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawEnvironmentData {
  const named = identifiableElementFromElement(el, ctx);
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    parameters: parametersFromElement(el, ctx),
  };
}

// ---- Environment Data Description ----

export interface RawEnvironmentDataDescription {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly envDataRefs: readonly OdxLinkRef[];
  readonly envDatas: readonly RawEnvironmentData[];
}

function envDataDescFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawEnvironmentDataDescription {
  const named = identifiableElementFromElement(el, ctx);
  const refsEl = optionalChild(el, "ENV-DATA-REFS");
  const envDataEls = children(el, "ENV-DATA");
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    envDataRefs: refsEl
      ? children(refsEl, "ENV-DATA-REF").map((r) => odxLinkRefFromElement(r, ctx))
      : [],
    envDatas: envDataEls.map((e) => environmentDataFromElement(e, ctx)),
  };
}

// ---- UnitSpec ----

export interface UnitSpec {
  readonly units: readonly Unit[];
}

function unitSpecFromElement(
  el: Element | null,
  ctx: OdxDocContext,
): UnitSpec | null {
  if (!el) return null;
  const unitsEl = optionalChild(el, "UNITS");
  const units = unitsEl
    ? children(unitsEl, "UNIT").map((u) => unitFromElement(u, ctx))
    : [];
  return { units };
}

// ---- DiagDataDictionarySpec ----

export interface RawDiagDataDictionarySpec {
  readonly dataObjectProps: readonly DataObjectProperty[];
  readonly structures: readonly RawStructure[];
  readonly dtcDops: readonly RawDtcDop[];
  readonly tables: readonly RawTable[];
  readonly multiplexers: readonly RawMultiplexer[];
  readonly fields: readonly RawField[];
  readonly envDatas: readonly RawEnvironmentData[];
  readonly envDataDescs: readonly RawEnvironmentDataDescription[];
  readonly unitSpec: UnitSpec | null;
}

export function diagDataDictionarySpecFromElement(
  parent: Element,
  ctx: OdxDocContext,
): RawDiagDataDictionarySpec | null {
  const el = optionalChild(parent, "DIAG-DATA-DICTIONARY-SPEC");
  if (!el) return null;

  const dopPropsEl = optionalChild(el, "DATA-OBJECT-PROPS");
  const structsEl = optionalChild(el, "STRUCTURES");
  const dtcDopsEl = optionalChild(el, "DTC-DOPS");
  const tablesEl = optionalChild(el, "TABLES");
  const muxEl = optionalChild(el, "MUXS");
  const fieldsEl = optionalChild(el, "STATIC-FIELDS") ?? optionalChild(el, "FIELDS");
  const envDatasEl = optionalChild(el, "ENV-DATAS");
  const envDataDescsEl = optionalChild(el, "ENV-DATA-DESCS");

  return {
    dataObjectProps: dopPropsEl
      ? children(dopPropsEl, "DATA-OBJECT-PROP").map((e) => dopFromElement(e, ctx))
      : [],
    structures: structsEl
      ? children(structsEl, "STRUCTURE").map((e) => structureFromElement(e, ctx))
      : [],
    dtcDops: dtcDopsEl
      ? children(dtcDopsEl, "DTC-DOP").map((e) => dtcDopFromElement(e, ctx))
      : [],
    tables: tablesEl
      ? children(tablesEl, "TABLE").map((e) => tableFromElement(e, ctx))
      : [],
    multiplexers: muxEl
      ? children(muxEl, "MUX").map((e) => multiplexerFromElement(e, ctx))
      : [],
    fields: fieldsEl
      ? [...children(fieldsEl, "STATIC-FIELD"), ...children(fieldsEl, "FIELD"),
         ...children(fieldsEl, "DYNAMIC-LENGTH-FIELD"), ...children(fieldsEl, "END-OF-PDU-FIELD"),
         ...children(fieldsEl, "DYNAMIC-ENDMARKER-FIELD")]
        .map((e) => fieldFromElement(e, ctx))
      : [],
    envDatas: envDatasEl
      ? children(envDatasEl, "ENV-DATA").map((e) => environmentDataFromElement(e, ctx))
      : [],
    envDataDescs: envDataDescsEl
      ? children(envDataDescsEl, "ENV-DATA-DESC").map((e) => envDataDescFromElement(e, ctx))
      : [],
    unitSpec: unitSpecFromElement(optionalChild(el, "UNIT-SPEC"), ctx),
  };
}

