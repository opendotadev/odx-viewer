/**
 * Database refresh pipeline — Phase 2: reference resolution + value inheritance.
 *
 * Mirrors the five-phase Database.refresh() from Java/Python:
 *   1. COLLECT_WRAPPERS — flatten all layers from containers
 *   2. BUILD_ODXLINKS — register identifiable objects in OdxLinkDatabase
 *   3. RESOLVE_ODXLINKS — resolve OdxLinkRef fields to their targets
 *   4. FINALIZE_INIT — value inheritance (computeAvailableObjects)
 *   5. RESOLVE_SNREFS — (minimal for now)
 *
 * Takes the raw parsed Database and produces resolved DiagLayer objects with
 * inherited services, DOPs, and communication parameters.
 */

import type { Database } from "./database";
import type {
  RawDiagLayer,
  RawDiagLayerContainer,
  RawDiagService,
  RawSingleEcuJob,
  RawRequest,
  RawResponse,
  RawParentRef,
  RawComparamInstance,
  RawFunctionalClass,
  RawAdditionalAudience,
  RawStateChart,
} from "./diag/parsing";
import type {
  RawDiagDataDictionarySpec,
  DataObjectProperty as RawDop,
  RawStructure,
  RawMultiplexer,
  RawMultiplexerCase,
  RawField,
  RawDtcDop,
  RawDiagnosticTroubleCode,
  RawTable,
  RawTableRow,
  Unit as RawUnit,
  RawParameter,
} from "./dd/parsing";
import type {
  HierarchyElement,
  DiagService,
  Request,
  Response,
  ComparamInstance,
  DiagLayerType,
  ResponseType,
} from "./diag/types";
import type {
  DiagDataDictionarySpec,
  DataObjectProperty,
  Structure,
  DtcDop,
  Table,
  TableRow,
  DopBase,
  Multiplexer,
  MultiplexerCase,
  MultiplexerDefaultCase,
  Field,
  StaticField,
  DiagnosticTroubleCode,
} from "./dd/types";
import type { Parameter } from "./parameter/types";
import type { OdxDocFragment, OdxId, OdxLinkRef } from "./model/types";
import type { PhysicalType } from "./codec/types";
import { NamedItemList } from "./model/named-item-list";
import { OdxLinkDatabase } from "./link/odx-link-database";
import {
  createEncodeState,
  createDecodeState,
  encodeComposite,
  decodeComposite,
  codedConstPrefix,
  prefixMatches,
} from "./codec/encode-decode";
import { OdxValues, type OdxValue } from "./value/odx-value";
import type { Message } from "./diag/types";

// ---- OdxValue wrapping / unwrapping ----

function unwrapOdxValue(v: OdxValue): unknown {
  switch (v.type) {
    case "int": return typeof v.value === "bigint" ? Number(v.value) : v.value;
    case "float": return v.value;
    case "text": return v.value;
    case "bytes": return v.value;
    case "struct": {
      const m = new Map<string, unknown>();
      for (const [k, child] of v.fields) m.set(k, unwrapOdxValue(child));
      return m;
    }
    case "list": return v.items.map(unwrapOdxValue);
    case "null": return null;
  }
}

function unwrapOdxMap(values: Map<string, OdxValue>): Map<string, unknown> {
  const m = new Map<string, unknown>();
  for (const [k, v] of values) m.set(k, unwrapOdxValue(v));
  return m;
}

function wrapToOdxValue(v: unknown): OdxValue {
  if (v === null || v === undefined) return OdxValues.NULL;
  if (typeof v === "number")
    return Number.isInteger(v) ? OdxValues.int(v) : OdxValues.float(v);
  if (typeof v === "bigint") return OdxValues.int(v);
  if (typeof v === "string") return OdxValues.text(v);
  if (v instanceof Uint8Array) return OdxValues.bytes(v);
  if (v instanceof Map) {
    const fields = new Map<string, OdxValue>();
    for (const [k, child] of v as Map<string, unknown>)
      fields.set(k, wrapToOdxValue(child));
    return OdxValues.struct(fields);
  }
  if (Array.isArray(v)) return OdxValues.list(v.map(wrapToOdxValue));
  if (typeof v === "object") {
    const fields = new Map<string, OdxValue>();
    for (const [k, child] of Object.entries(v as Record<string, unknown>))
      fields.set(k, wrapToOdxValue(child));
    return OdxValues.struct(fields);
  }
  return OdxValues.text(String(v));
}

function wrapToOdxMap(values: Map<string, unknown>): ReadonlyMap<string, OdxValue> {
  const m = new Map<string, OdxValue>();
  for (const [k, v] of values) m.set(k, wrapToOdxValue(v));
  return m;
}

// ---- Inheritance priority (ASAM MCD-2 §7.3.2.4.4) ----

const INHERITANCE_PRIORITY: Record<string, number> = {
  PROTOCOL: 1,
  "FUNCTIONAL-GROUP": 2,
  "BASE-VARIANT": 3,
  "ECU-VARIANT": 4,
  "ECU-SHARED-DATA": 100,
};

function layerPriority(variantType: string): number {
  return INHERITANCE_PRIORITY[variantType] ?? 0;
}

function mapLayerType(raw: string): DiagLayerType {
  return raw.replace(/-/g, "_") as DiagLayerType;
}

function mapResponseType(raw: string): ResponseType {
  return raw.replace(/-/g, "_") as ResponseType;
}

// ---- OdxId construction from raw id + doc fragments ----

function makeOdxId(
  rawId: string | null,
  docFragments: readonly OdxDocFragment[],
): OdxId | null {
  if (rawId === null) return null;
  return { localId: rawId, docFragments };
}

// ---- Registration (Phase 2: BUILD_ODXLINKS) ----

interface LayerEntry {
  readonly raw: RawDiagLayer;
  readonly docFragments: readonly OdxDocFragment[];
}

function registerIfId(
  odxLinks: OdxLinkDatabase,
  id: string | null,
  frags: readonly OdxDocFragment[],
  obj: unknown,
): void {
  if (id) {
    odxLinks.register({ localId: id, docFragments: frags }, obj);
  }
}

function registerDddObjects(
  odxLinks: OdxLinkDatabase,
  ddd: RawDiagDataDictionarySpec,
  frags: readonly OdxDocFragment[],
): void {
  for (const dop of ddd.dataObjectProps)
    registerIfId(odxLinks, dop.odxId, frags, dop);
  for (const struct of ddd.structures)
    registerIfId(odxLinks, struct.odxId, frags, struct);
  for (const dtcDop of ddd.dtcDops)
    registerIfId(odxLinks, dtcDop.odxId, frags, dtcDop);
  for (const table of ddd.tables) {
    registerIfId(odxLinks, table.odxId, frags, table);
    for (const row of table.tableRows)
      registerIfId(odxLinks, row.odxId, frags, row);
  }
  for (const mux of ddd.multiplexers)
    registerIfId(odxLinks, mux.odxId, frags, mux);
  for (const field of ddd.fields)
    registerIfId(odxLinks, field.odxId, frags, field);
  for (const envData of ddd.envDatas)
    registerIfId(odxLinks, envData.odxId, frags, envData);
  for (const envDataDesc of ddd.envDataDescs)
    registerIfId(odxLinks, envDataDesc.odxId, frags, envDataDesc);
  if (ddd.unitSpec) {
    for (const unit of ddd.unitSpec.units)
      registerIfId(odxLinks, unit.odxId, frags, unit);
  }
}

function buildOdxLinkDatabase(containers: readonly RawDiagLayerContainer[]): {
  odxLinks: OdxLinkDatabase;
  layerEntries: LayerEntry[];
} {
  const odxLinks = new OdxLinkDatabase();
  const layerEntries: LayerEntry[] = [];

  for (const container of containers) {
    const containerFrag: OdxDocFragment = {
      docName: container.shortName,
      docType: "CONTAINER",
    };

    const allLayers = [
      ...container.protocols,
      ...container.functionalGroups,
      ...container.baseVariants,
      ...container.ecuVariants,
      ...container.ecuSharedDatas,
    ];

    for (const rawLayer of allLayers) {
      const layerFrag: OdxDocFragment = {
        docName: rawLayer.shortName,
        docType: "CONTAINER",
      };
      const docFragments: OdxDocFragment[] = [containerFrag, layerFrag];

      registerIfId(odxLinks, rawLayer.odxId, docFragments, rawLayer);

      for (const req of rawLayer.requests)
        registerIfId(odxLinks, req.odxId, docFragments, req);
      for (const resp of [
        ...rawLayer.positiveResponses,
        ...rawLayer.negativeResponses,
        ...rawLayer.globalNegativeResponses,
      ]) {
        registerIfId(odxLinks, resp.odxId, docFragments, resp);
      }
      for (const svc of rawLayer.diagComms)
        registerIfId(odxLinks, svc.odxId, docFragments, svc);
      for (const job of rawLayer.singleEcuJobs)
        registerIfId(odxLinks, job.odxId, docFragments, job);

      if (rawLayer.diagDataDictionarySpec)
        registerDddObjects(
          odxLinks,
          rawLayer.diagDataDictionarySpec,
          docFragments,
        );

      for (const fc of rawLayer.functionalClasses)
        registerIfId(odxLinks, fc.odxId, docFragments, fc);
      for (const aa of rawLayer.additionalAudiences)
        registerIfId(odxLinks, aa.odxId, docFragments, aa);
      for (const sc of rawLayer.stateCharts) {
        registerIfId(odxLinks, sc.odxId, docFragments, sc);
        for (const st of sc.states)
          registerIfId(odxLinks, st.odxId, docFragments, st);
      }

      layerEntries.push({ raw: rawLayer, docFragments });
    }
  }

  return { odxLinks, layerEntries };
}

// ---- Resolution helpers ----

function resolveRef<T>(
  odxLinks: OdxLinkDatabase,
  ref: OdxLinkRef | null,
): T | undefined {
  if (!ref) return undefined;
  return odxLinks.resolve<T>(ref);
}

// ---- Parameter isRequired / isSettable by type ----

const SETTABLE_TYPES = new Set(["VALUE", "LENGTH-KEY", "TABLE-KEY"]);
const REQUIRED_TYPES = new Set(["VALUE", "LENGTH-KEY", "TABLE-KEY"]);

// ---- Build resolved parameters ----

function resolveParameter(
  raw: RawParameter,
  odxLinks: OdxLinkDatabase,
): Parameter {
  const rawDop = resolveRef<
    RawDop | RawStructure | RawDtcDop | RawMultiplexer | RawField
  >(odxLinks, raw.dopRef);
  const resolvedDop = rawDop ? buildDopBase(rawDop, odxLinks) : null;

  const base = {
    shortName: raw.shortName,
    longName: raw.longName,
    parameterType: raw.parameterType,
    semantic: raw.semantic,
    bytePosition: raw.bytePosition,
    bitPosition: raw.bitPosition,
    isRequired: REQUIRED_TYPES.has(raw.parameterType),
    isSettable: SETTABLE_TYPES.has(raw.parameterType),
    staticBitLength(): number | null {
      if (raw.bitLength !== null) return raw.bitLength;
      if (raw.diagCodedType?.bitLength != null)
        return raw.diagCodedType.bitLength;
      if (resolvedDop && "diagCodedType" in resolvedDop) {
        const dct = (resolvedDop as DataObjectProperty).diagCodedType;
        return dct?.bitLength ?? null;
      }
      return null;
    },
  };

  switch (raw.parameterType) {
    case "CODED-CONST":
      return {
        ...base,
        codedValue: raw.codedValue,
        diagCodedType: raw.diagCodedType,
      } as Parameter;
    case "NRC-CONST":
      return {
        ...base,
        codedValues: raw.codedValues,
        diagCodedType: raw.diagCodedType,
      } as Parameter;
    case "MATCHING-REQUEST-PARAM":
      return {
        ...base,
        requestBytePos: raw.requestBytePos,
        byteLength: raw.byteLength,
      } as Parameter;
    case "VALUE":
      return {
        ...base,
        dop: resolvedDop,
        physicalDefaultValue: raw.physicalDefaultValue,
      } as Parameter;
    case "PHYS-CONST":
      return {
        ...base,
        dop: resolvedDop,
        physicalConstantValue: raw.physicalConstantValue,
      } as Parameter;
    default:
      if (resolvedDop !== null) {
        return { ...base, dop: resolvedDop } as Parameter;
      }
      return base;
  }
}

function resolveParameters(
  raws: readonly RawParameter[],
  odxLinks: OdxLinkDatabase,
): NamedItemList<Parameter> {
  return new NamedItemList(raws.map((r) => resolveParameter(r, odxLinks)));
}

// ---- Build resolved DOP types ----

function isDop(raw: unknown): raw is RawDop {
  return (
    raw !== null &&
    typeof raw === "object" &&
    "diagCodedType" in raw &&
    "compuMethod" in raw &&
    !("dtcs" in raw) &&
    !("byteSize" in raw)
  );
}

function buildDopBase(
  raw: RawDop | RawStructure | RawDtcDop | RawMultiplexer | RawField | RawTable,
  odxLinks: OdxLinkDatabase,
): DopBase {
  if (isDop(raw)) return buildDataObjectProperty(raw, odxLinks);
  if ("parameters" in raw && "byteSize" in raw)
    return buildStructure(raw as RawStructure, odxLinks);
  if ("dtcs" in raw) return buildDtcDop(raw as RawDtcDop);
  if ("cases" in raw) return buildMultiplexer(raw as RawMultiplexer, odxLinks);
  if ("fieldType" in raw) return buildField(raw as RawField, odxLinks);
  if ("tableRows" in raw) return buildTable(raw as RawTable, odxLinks);
  return {
    odxId: null,
    shortName: (raw as { shortName?: string }).shortName ?? "",
    longName: (raw as { longName?: string | null }).longName ?? null,
    dopType: "UNKNOWN",
  };
}

function convertPhysicalType(
  raw: { baseDataType: string | null; displayRadix: string | null; precision: number | null } | null,
): PhysicalType | null {
  if (!raw || !raw.baseDataType) return null;
  return raw as PhysicalType;
}

function buildDataObjectProperty(
  raw: RawDop,
  odxLinks: OdxLinkDatabase,
): DataObjectProperty {
  const unit = raw.unitRef
    ? resolveRef<RawUnit>(odxLinks, raw.unitRef)
    : null;
  return {
    odxId: raw.odxId ? { localId: raw.odxId, docFragments: [] } : null,
    shortName: raw.shortName,
    longName: raw.longName,
    dopType: "DOP",
    diagCodedType: raw.diagCodedType,
    physicalType: convertPhysicalType(raw.physicalType),
    compuMethod: raw.compuMethod,
    unit: unit
      ? { shortName: unit.shortName, displayName: unit.displayName }
      : null,
  };
}

function buildStructure(
  raw: RawStructure,
  odxLinks: OdxLinkDatabase,
): Structure {
  return {
    odxId: raw.odxId ? { localId: raw.odxId, docFragments: [] } : null,
    shortName: raw.shortName,
    longName: raw.longName,
    dopType: "STRUCTURE",
    parameters: resolveParameters(raw.parameters, odxLinks).toList(),
    byteSize: raw.byteSize,
  };
}

function buildDtcDop(raw: RawDtcDop): DtcDop {
  return {
    odxId: raw.odxId ? { localId: raw.odxId, docFragments: [] } : null,
    shortName: raw.shortName,
    longName: raw.longName,
    dopType: "DTC-DOP",
    diagCodedType: raw.diagCodedType,
    physicalType: convertPhysicalType(raw.physicalType),
    compuMethod: raw.compuMethod,
    dtcs: raw.dtcs.map(buildDtc),
    isVisible: raw.isVisible,
  };
}

function buildDtc(raw: RawDiagnosticTroubleCode): DiagnosticTroubleCode {
  return {
    shortName: raw.shortName,
    troubleCode: raw.troubleCode,
    displayTroubleCode: raw.displayTroubleCode,
    text: raw.text,
    level: raw.level,
    isTemporary: raw.isTemporary,
  };
}

function buildMultiplexer(
  raw: RawMultiplexer,
  odxLinks: OdxLinkDatabase,
): Multiplexer {
  const switchKeyDop = raw.switchKeyDopRef
    ? resolveRef<RawDop>(odxLinks, raw.switchKeyDopRef)
    : raw.switchKeyRef
      ? resolveRef<RawDop>(odxLinks, raw.switchKeyRef)
      : null;

  return {
    odxId: raw.odxId ? { localId: raw.odxId, docFragments: [] } : null,
    shortName: raw.shortName,
    longName: raw.longName,
    dopType: "MULTIPLEXER",
    switchKey: switchKeyDop
      ? { dop: buildDataObjectProperty(switchKeyDop, odxLinks) }
      : null,
    cases: raw.cases.map((c) => buildMuxCase(c, odxLinks)),
    defaultCase: raw.defaultCase
      ? buildMuxDefaultCase(raw.defaultCase, odxLinks)
      : null,
    bytePosition: raw.bytePosition,
    isVisible: raw.isVisible,
  };
}

function buildMuxCase(
  raw: RawMultiplexerCase,
  odxLinks: OdxLinkDatabase,
): MultiplexerCase {
  const struct = raw.structureRef
    ? resolveRef<RawStructure>(odxLinks, raw.structureRef)
    : null;
  return {
    shortName: raw.shortName,
    longName: raw.longName,
    structure: struct ? buildStructure(struct, odxLinks) : null,
  };
}

function buildMuxDefaultCase(
  raw: RawMultiplexerCase,
  odxLinks: OdxLinkDatabase,
): MultiplexerDefaultCase {
  const struct = raw.structureRef
    ? resolveRef<RawStructure>(odxLinks, raw.structureRef)
    : null;
  return {
    shortName: raw.shortName,
    longName: raw.longName,
    structure: struct ? buildStructure(struct, odxLinks) : null,
  };
}

function buildField(
  raw: RawField,
  odxLinks: OdxLinkDatabase,
): Field | StaticField {
  const struct = raw.structureRef
    ? resolveRef<RawStructure>(odxLinks, raw.structureRef)
    : null;
  const base: Field = {
    odxId: raw.odxId ? { localId: raw.odxId, docFragments: [] } : null,
    shortName: raw.shortName,
    longName: raw.longName,
    dopType: "FIELD",
    structure: struct ? buildStructure(struct, odxLinks) : null,
  };
  if (raw.fixedNumberOfItems !== null) {
    return {
      ...base,
      fixedNumberOfItems: raw.fixedNumberOfItems,
    } as StaticField;
  }
  return base;
}

function buildTable(raw: RawTable, odxLinks: OdxLinkDatabase): Table {
  const keyDop = raw.keyDopRef
    ? resolveRef<RawDop>(odxLinks, raw.keyDopRef)
    : null;
  return {
    odxId: raw.odxId ? { localId: raw.odxId, docFragments: [] } : null,
    shortName: raw.shortName,
    longName: raw.longName,
    dopType: "TABLE",
    keyDop: keyDop ? buildDataObjectProperty(keyDop, odxLinks) : null,
    tableRows: raw.tableRows.map((r) => buildTableRow(r, odxLinks)),
  };
}

function buildTableRow(raw: RawTableRow, odxLinks: OdxLinkDatabase): TableRow {
  const struct = raw.structureRef
    ? resolveRef<RawStructure>(odxLinks, raw.structureRef)
    : null;
  const dop = raw.dopRef ? resolveRef<RawDop>(odxLinks, raw.dopRef) : null;
  return {
    shortName: raw.shortName,
    longName: raw.longName,
    key: raw.key,
    semantic: raw.semantic,
    structure: struct ? buildStructure(struct, odxLinks) : null,
    dop: dop ? buildDataObjectProperty(dop, odxLinks) : null,
  };
}

// ---- Build resolved Request / Response ----

function buildRequest(raw: RawRequest, odxLinks: OdxLinkDatabase): Request {
  return {
    shortName: raw.shortName,
    longName: raw.longName,
    parameters: resolveParameters(raw.parameters, odxLinks),
  };
}

function buildResponse(raw: RawResponse, odxLinks: OdxLinkDatabase): Response {
  return {
    shortName: raw.shortName,
    longName: raw.longName,
    responseType: mapResponseType(raw.responseType),
    parameters: resolveParameters(raw.parameters, odxLinks),
  };
}

// ---- Build resolved DiagService ----

function buildDiagService(
  raw: RawDiagService,
  odxLinks: OdxLinkDatabase,
  docFragments: readonly OdxDocFragment[],
): DiagService {
  const rawRequest = resolveRef<RawRequest>(odxLinks, raw.requestRef);
  const rawPosResponses = raw.posResponseRefs
    .map((ref) => resolveRef<RawResponse>(odxLinks, ref))
    .filter((r): r is RawResponse => r !== undefined);
  const rawNegResponses = raw.negResponseRefs
    .map((ref) => resolveRef<RawResponse>(odxLinks, ref))
    .filter((r): r is RawResponse => r !== undefined);

  const request = rawRequest ? buildRequest(rawRequest, odxLinks) : null;
  const positiveResponses = new NamedItemList(
    rawPosResponses.map((r) => buildResponse(r, odxLinks)),
  );
  const negativeResponses = new NamedItemList(
    rawNegResponses.map((r) => buildResponse(r, odxLinks)),
  );

  const svc: DiagService = {
    odxId: makeOdxId(raw.odxId, docFragments),
    shortName: raw.shortName,
    longName: raw.longName,
    description: raw.description,
    semantic: raw.semantic,
    request,
    positiveResponses,
    negativeResponses,

    encodeRequest(values: Map<string, OdxValue>): Uint8Array {
      if (!request) throw new Error("Service has no request");
      const plainValues = unwrapOdxMap(values);
      const state = createEncodeState(16);
      encodeComposite(request.parameters, plainValues, state);
      return state.codedMessage.slice(
        0,
        Math.ceil(state.cursorBitPosition / 8),
      );
    },

    encodePositiveResponse(
      codedRequest: Uint8Array,
      index: number,
      values: Map<string, OdxValue>,
    ): Uint8Array {
      const resp = positiveResponses.get(index);
      if (!resp) throw new Error(`No positive response at index ${index}`);
      const plainValues = unwrapOdxMap(values);
      const state = createEncodeState(16, codedRequest);
      encodeComposite(resp.parameters, plainValues, state);
      return state.codedMessage.slice(
        0,
        Math.ceil(state.cursorBitPosition / 8),
      );
    },

    encodeNegativeResponse(
      codedRequest: Uint8Array,
      index: number,
      values: Map<string, OdxValue>,
    ): Uint8Array {
      const resp = negativeResponses.get(index);
      if (!resp) throw new Error(`No negative response at index ${index}`);
      const plainValues = unwrapOdxMap(values);
      const state = createEncodeState(16, codedRequest);
      encodeComposite(resp.parameters, plainValues, state);
      return state.codedMessage.slice(
        0,
        Math.ceil(state.cursorBitPosition / 8),
      );
    },

    decodeMessage(pdu: Uint8Array): Message {
      const candidates: { coding: { shortName: string }; type: string; params: NamedItemList<Parameter> }[] = [];
      if (request) candidates.push({ coding: request, type: "REQUEST", params: request.parameters });
      for (const r of positiveResponses) candidates.push({ coding: r, type: "RESPONSE", params: r.parameters });
      for (const r of negativeResponses) candidates.push({ coding: r, type: "NEGATIVE", params: r.parameters });

      for (const c of candidates) {
        const prefix = codedConstPrefix(c.params);
        if (prefixMatches(pdu, prefix)) {
          const state = createDecodeState(pdu);
          const plainValues = decodeComposite(c.params, state);
          return {
            service: svc,
            codingObject: { shortName: c.coding.shortName },
            values: wrapToOdxMap(plainValues),
          };
        }
      }
      if (candidates.length > 0) {
        const c = candidates[0];
        const state = createDecodeState(pdu);
        const plainValues = decodeComposite(c.params, state);
        return {
          service: svc,
          codingObject: { shortName: c.coding.shortName },
          values: wrapToOdxMap(plainValues),
        };
      }
      throw new Error("No coding object matches the PDU");
    },
  };
  return svc;
}

// ---- Build DiagService from SingleEcuJob ----

function buildSingleEcuJobAsService(
  raw: RawSingleEcuJob,
  docFragments: readonly OdxDocFragment[],
): DiagService {
  return {
    odxId: makeOdxId(raw.odxId, docFragments),
    shortName: raw.shortName,
    longName: raw.longName,
    description: raw.description,
    semantic: raw.semantic,
    request: null,
    positiveResponses: new NamedItemList([]),
    negativeResponses: new NamedItemList([]),
    encodeRequest() {
      throw new Error("SingleEcuJob encode not implemented");
    },
    encodePositiveResponse() {
      throw new Error("SingleEcuJob encode not implemented");
    },
    encodeNegativeResponse() {
      throw new Error("SingleEcuJob encode not implemented");
    },
    decodeMessage() {
      throw new Error("SingleEcuJob decode not implemented");
    },
  };
}

// ---- Build resolved ComparamInstance ----

function buildComparamInstance(raw: RawComparamInstance): ComparamInstance {
  return {
    shortName: raw.shortName,
    specRefId: raw.ref.refId,
    value: raw.simpleValue,
    protocolSnref: raw.protocolSnref,
  };
}

// ---- Intermediate layer — holds both raw and resolved local data for inheritance ----

interface IntermediateLayer {
  readonly raw: RawDiagLayer;
  readonly docFragments: readonly OdxDocFragment[];
  readonly odxId: OdxId | null;
  readonly shortName: string;
  readonly variantType: string;
  readonly localServices: DiagService[];
  readonly localGlobalNegResponses: Response[];
  readonly localFunctionalClasses: readonly RawFunctionalClass[];
  readonly localAdditionalAudiences: readonly RawAdditionalAudience[];
  readonly localStateCharts: readonly RawStateChart[];
  readonly localDdd: RawDiagDataDictionarySpec | null;
  readonly localComparamRefs: readonly RawComparamInstance[];
  resolvedParents: Array<{
    layer: IntermediateLayer;
    parentRef: RawParentRef;
  }>;
}

// ---- Value inheritance (Python _compute_available_objects) ----

interface Named {
  readonly shortName: string;
}

function computeAvailableObjects<T extends Named>(
  layer: IntermediateLayer,
  getLocalObjects: (l: IntermediateLayer) => readonly T[],
  getNotInherited: (parentRef: RawParentRef) => readonly string[],
): T[] {
  const localObjects = getLocalObjects(layer);
  const localShortNames = new Set(localObjects.map((o) => o.shortName));

  const resultObjects = new Map<string, T>();
  const resultLayers = new Map<string, IntermediateLayer>();

  const sortedParents = parentRefsSortedByPriority(layer, true);

  for (const { layer: parent, parentRef } of sortedParents) {
    const notInherited = new Set(getNotInherited(parentRef));
    const parentObjects = computeAvailableObjects(
      parent,
      getLocalObjects,
      getNotInherited,
    );

    for (const obj of parentObjects) {
      const sn = obj.shortName;
      if (notInherited.has(sn)) continue;

      if (!resultObjects.has(sn)) {
        resultObjects.set(sn, obj);
        resultLayers.set(sn, parent);
        continue;
      }

      const origPriority = layerPriority(resultLayers.get(sn)!.variantType);
      const newPriority = layerPriority(parent.variantType);

      if (newPriority < origPriority) continue;
      if (origPriority < newPriority) {
        resultObjects.set(sn, obj);
        resultLayers.set(sn, parent);
        continue;
      }
      if (localShortNames.has(sn)) continue;
      // Same priority, different value — skip silently (conflict)
    }
  }

  for (const obj of localObjects) {
    resultObjects.set(obj.shortName, obj);
    resultLayers.set(obj.shortName, layer);
  }

  return [...resultObjects.values()];
}

function parentRefsSortedByPriority(
  layer: IntermediateLayer,
  highestFirst: boolean,
): IntermediateLayer["resolvedParents"] {
  const parents = [...layer.resolvedParents];
  parents.sort((a, b) => {
    const pa = layerPriority(a.layer.variantType);
    const pb = layerPriority(b.layer.variantType);
    return highestFirst ? pb - pa : pa - pb;
  });
  return parents;
}

// ---- Inherited DDD spec ----

const EMPTY_DDD: RawDiagDataDictionarySpec = {
  dataObjectProps: [],
  structures: [],
  dtcDops: [],
  tables: [],
  multiplexers: [],
  fields: [],
  envDatas: [],
  envDataDescs: [],
  unitSpec: null,
};

function localDdd(layer: IntermediateLayer): RawDiagDataDictionarySpec {
  return layer.localDdd ?? EMPTY_DDD;
}

function computeInheritedDiagDataDictionary(
  layer: IntermediateLayer,
  odxLinks: OdxLinkDatabase,
): DiagDataDictionarySpec {
  const dops = computeAvailableObjects<RawDop>(
    layer,
    (l) => localDdd(l).dataObjectProps,
    (pr) => pr.notInheritedDops,
  );
  const structures = computeAvailableObjects<RawStructure>(
    layer,
    (l) => localDdd(l).structures,
    (pr) => pr.notInheritedDops,
  );
  const dtcDops = computeAvailableObjects<RawDtcDop>(
    layer,
    (l) => localDdd(l).dtcDops,
    (pr) => pr.notInheritedDops,
  );
  const tables = computeAvailableObjects<RawTable>(
    layer,
    (l) => localDdd(l).tables,
    (pr) => pr.notInheritedTables,
  );

  return {
    dataObjectProps: dops.map((d) => buildDataObjectProperty(d, odxLinks)),
    structures: structures.map((s) => buildStructure(s, odxLinks)),
    dtcDops: dtcDops.map(buildDtcDop),
    tables: tables.map((t) => buildTable(t, odxLinks)),
  };
}

// ---- Communication parameter merge ----

function computeAvailableCommunicationParameters(
  layer: IntermediateLayer,
): ComparamInstance[] {
  const merged = new Map<string, ComparamInstance>();

  const sortedParents = parentRefsSortedByPriority(layer, false);
  for (const { layer: parent } of sortedParents) {
    for (const cp of computeAvailableCommunicationParameters(parent)) {
      const key = `${cp.specRefId}|${cp.protocolSnref ?? ""}`;
      merged.set(key, cp);
    }
  }

  for (const raw of layer.localComparamRefs) {
    const cp = buildComparamInstance(raw);
    const key = `${raw.ref.refId}|${cp.protocolSnref ?? ""}`;
    merged.set(key, cp);
  }

  return [...merged.values()];
}

// ---- Build final resolved DiagLayer ----

function buildResolvedLayer(
  layer: IntermediateLayer,
  odxLinks: OdxLinkDatabase,
): HierarchyElement {
  const effectiveServices = computeAvailableObjects<DiagService>(
    layer,
    (l) => l.localServices,
    (pr) => pr.notInheritedDiagComms,
  );

  const effectiveDdd = computeInheritedDiagDataDictionary(layer, odxLinks);
  const effectiveComparamRefs =
    computeAvailableCommunicationParameters(layer);

  return {
    odxId: layer.odxId,
    shortName: layer.shortName,
    variantType: mapLayerType(layer.variantType),
    longName: layer.raw.longName,
    services: new NamedItemList(effectiveServices),
    diagDataDictionarySpec: effectiveDdd,
    comparamRefs: effectiveComparamRefs,

    decode(pdu: Uint8Array): Message[] {
      const results: Message[] = [];
      for (const svc of effectiveServices) {
        try {
          results.push(svc.decodeMessage(pdu));
        } catch { /* no match */ }
      }
      return results;
    },
    decodeResponse(response: Uint8Array, _request: Uint8Array): Message[] {
      const results: Message[] = [];
      for (const svc of effectiveServices) {
        for (const resp of [...svc.positiveResponses, ...svc.negativeResponses]) {
          const prefix = codedConstPrefix(resp.parameters);
          if (prefixMatches(response, prefix)) {
            const state = createDecodeState(response);
            const plainValues = decodeComposite(resp.parameters, state);
            results.push({
              service: svc,
              codingObject: { shortName: resp.shortName },
              values: wrapToOdxMap(plainValues),
            });
          }
        }
      }
      return results;
    },
  };
}

// ---- Top-level refresh ----

export function refreshDatabase(
  raw: Database,
): readonly HierarchyElement[] {
  const { odxLinks, layerEntries } = buildOdxLinkDatabase(
    raw.diagLayerContainers,
  );

  // Resolve DOP unit refs (the one mutable field marked for Phase 2)
  for (const entry of layerEntries) {
    const ddd = entry.raw.diagDataDictionarySpec;
    if (!ddd) continue;
    for (const dop of ddd.dataObjectProps) {
      if (dop.unitRef) {
        const unit = resolveRef<RawUnit>(odxLinks, dop.unitRef);
        if (unit) dop.unit = unit;
      }
    }
  }

  // Build intermediate layers — two passes to allow parent ref resolution
  const layersByRaw = new Map<RawDiagLayer, IntermediateLayer>();

  // Pass 1: create without parent refs
  for (const entry of layerEntries) {
    const layer: IntermediateLayer = {
      raw: entry.raw,
      docFragments: entry.docFragments,
      odxId: makeOdxId(entry.raw.odxId, entry.docFragments),
      shortName: entry.raw.shortName,
      variantType: entry.raw.variantType,
      localServices: [
        ...entry.raw.diagComms.map((svc) =>
          buildDiagService(svc, odxLinks, entry.docFragments),
        ),
        ...entry.raw.singleEcuJobs.map((job) =>
          buildSingleEcuJobAsService(job, entry.docFragments),
        ),
      ],
      localGlobalNegResponses: entry.raw.globalNegativeResponses.map((r) =>
        buildResponse(r, odxLinks),
      ),
      localFunctionalClasses: entry.raw.functionalClasses,
      localAdditionalAudiences: entry.raw.additionalAudiences,
      localStateCharts: entry.raw.stateCharts,
      localDdd: entry.raw.diagDataDictionarySpec,
      localComparamRefs: entry.raw.comparamRefs,
      resolvedParents: [],
    };
    layersByRaw.set(entry.raw, layer);
  }

  // Pass 2: resolve parent refs
  for (const entry of layerEntries) {
    const intermediate = layersByRaw.get(entry.raw)!;
    for (const parentRef of entry.raw.parentRefs) {
      const parentRaw = resolveRef<RawDiagLayer>(
        odxLinks,
        parentRef.layerRef,
      );
      if (parentRaw) {
        const parentIntermediate = layersByRaw.get(parentRaw);
        if (parentIntermediate) {
          intermediate.resolvedParents.push({
            layer: parentIntermediate,
            parentRef,
          });
        }
      }
    }
  }

  // Build final resolved layers with inheritance
  return layerEntries.map((entry) => {
    const intermediate = layersByRaw.get(entry.raw)!;
    return buildResolvedLayer(intermediate, odxLinks);
  });
}
