/**
 * Encode/decode glue for the web UI — direct TS port of the Java CodecService.
 * Replaces the POST /api/databases/{id}/encode and /decode endpoints.
 *
 * Turns a DiagService into a fillable EncodeForm, encodes physical values to PDU bytes,
 * and decodes PDU bytes back into decoded messages.
 */

import type { OdxDatabase } from "../odxtools";
import type { DiagService, DiagLayer, Response, Message } from "../odxtools/diag/types";
import type {
  Parameter,
  ParameterWithDop,
  CodedConstParameter,
  PhysicalConstantParameter,
  NrcConstParameter,
  ValueParameter,
  TableStructParameter,
} from "../odxtools/parameter/types";
import type {
  DopBase,
  DataObjectProperty,
  Structure,
  BasicStructure,
  Multiplexer,
  Field,
  StaticField,
  DtcDop,
  Table,
  TableRow,
} from "../odxtools/dd/types";
import type { OdxValue } from "../odxtools/value/odx-value";
import { OdxValues } from "../odxtools/value/odx-value";
import type {
  EncodeForm,
  EncodeResult,
  DecodeResult,
  EncodeTarget,
  ParamField,
  ResponseForm,
  CaseOption,
  DecodedMessage,
  DecodedParam,
} from "../../api";

const LAYER_PREFIX = "layer:";
const SERVICE_SEP = "/svc:";
const MAX_STRUCT_DEPTH = 8;

// ---- encode form ----

export function buildEncodeForm(
  db: OdxDatabase,
  serviceId: string,
): EncodeForm {
  const service = resolveService(db, serviceId);
  const request = service.request;
  const hasRequest = request !== null;
  const requestName = hasRequest ? request.shortName : null;
  const parameters = hasRequest ? fieldsOf(request.parameters) : [];
  const positive = responseForms(service.positiveResponses);
  const negative = responseForms(service.negativeResponses);
  return {
    serviceId,
    serviceName: service.shortName,
    requestName,
    hasRequest,
    parameters,
    positiveResponses: positive,
    negativeResponses: negative,
  };
}

function responseForms(responses: Iterable<Response> & { size: number; get(i: number): Response }): ResponseForm[] {
  const forms: ResponseForm[] = [];
  for (let i = 0; i < responses.size; i++) {
    const resp = responses.get(i);
    forms.push({
      index: i,
      shortName: resp.shortName,
      longName: resp.longName,
      responseType: resp.responseType,
      parameters: fieldsOf(resp.parameters),
    });
  }
  return forms;
}

function fieldsOf(parameters: Iterable<Parameter>): ParamField[] {
  const fields: ParamField[] = [];
  for (const param of parameters) {
    fields.push(field(param, 0));
  }
  return fields;
}

function field(param: Parameter, depth: number): ParamField {
  const isSettableVal = settable(param);
  const isRequiredVal = isSettableVal && required(param);

  if (isSettableVal && depth < MAX_STRUCT_DEPTH && isTableStruct(param)) {
    const rows = tableRowCases(param, depth);
    if (rows !== null) {
      return complex(param, isRequiredVal, "TABLE", rows, null, null);
    }
  }

  const dopBase = dopOf(param);

  if (isStructure(dopBase) && isSettableVal && depth < MAX_STRUCT_DEPTH) {
    return {
      shortName: param.shortName,
      longName: param.longName,
      parameterType: param.parameterType,
      required: isRequiredVal,
      editable: true,
      valueType: "STRUCT",
      unit: null,
      defaultValue: null,
      note: null,
      fixedValue: null,
      options: null,
      children: structFieldsOf(dopBase, depth),
      cases: null,
      item: null,
      fixedItems: null,
    };
  }

  if (isMultiplexer(dopBase) && isSettableVal && depth < MAX_STRUCT_DEPTH) {
    return complex(param, isRequiredVal, "MUX", muxCases(dopBase, depth), null, null);
  }

  if (isField(dopBase) && isSettableVal && depth < MAX_STRUCT_DEPTH && dopBase.structure !== null) {
    const item = itemTemplate(param.shortName, dopBase.structure, depth);
    const fixed = isStaticField(dopBase) ? dopBase.fixedNumberOfItems : null;
    return complex(param, isRequiredVal, "LIST", null, item, fixed);
  }

  if (isDtcDop(dopBase) && isSettableVal) {
    const options = dtcOptions(dopBase);
    return {
      shortName: param.shortName,
      longName: param.longName,
      parameterType: param.parameterType,
      required: isRequiredVal,
      editable: true,
      valueType: "TEXT",
      unit: null,
      defaultValue: null,
      note: null,
      fixedValue: null,
      options,
      children: null,
      cases: null,
      item: null,
      fixedItems: null,
    };
  }

  const dop = simpleDop(dopBase);
  const editable = isSettableVal && dop !== null;
  return {
    shortName: param.shortName,
    longName: param.longName,
    parameterType: param.parameterType,
    required: isRequiredVal,
    editable,
    valueType: valueType(param, isSettableVal, dop),
    unit: unitOf(dop),
    defaultValue: defaultValueOf(param),
    note: noteOf(param, isSettableVal, dop),
    fixedValue: fixedValueOf(param),
    options: optionsOf(dop),
    children: null,
    cases: null,
    item: null,
    fixedItems: null,
  };
}

function complex(
  param: Parameter,
  isRequired: boolean,
  vt: string,
  cases: CaseOption[] | null,
  item: ParamField | null,
  fixedItems: number | null,
): ParamField {
  return {
    shortName: param.shortName,
    longName: param.longName,
    parameterType: param.parameterType,
    required: isRequired,
    editable: true,
    valueType: vt as ParamField["valueType"],
    unit: null,
    defaultValue: null,
    note: null,
    fixedValue: null,
    options: null,
    children: null,
    cases,
    item,
    fixedItems,
  };
}

function structFieldsOf(struct: BasicStructure, depth: number): ParamField[] {
  const children: ParamField[] = [];
  for (const sub of struct.parameters) {
    children.push(field(sub, depth + 1));
  }
  return children;
}

function muxCases(mux: Multiplexer, depth: number): CaseOption[] {
  const cases: CaseOption[] = [];
  for (const muxCase of mux.cases) {
    cases.push({
      shortName: muxCase.shortName,
      longName: muxCase.longName,
      fields: muxCase.structure ? structFieldsOf(muxCase.structure, depth) : [],
    });
  }
  const defaultCase = mux.defaultCase;
  if (defaultCase) {
    cases.push({
      shortName: defaultCase.shortName,
      longName: defaultCase.longName,
      fields: defaultCase.structure ? structFieldsOf(defaultCase.structure, depth) : [],
    });
  }
  return cases;
}

function tableRowCases(param: TableStructParameter, depth: number): CaseOption[] | null {
  let table: Table | null;
  try {
    table = param.table();
  } catch {
    return null;
  }
  if (!table) return null;
  const rows: CaseOption[] = [];
  for (const row of table.tableRows) {
    rows.push({
      shortName: row.shortName,
      longName: row.longName,
      fields: row.structure ? structFieldsOf(row.structure, depth) : [],
    });
  }
  return rows;
}

function dtcOptions(dtcDop: DtcDop): string[] | null {
  const options: string[] = [];
  for (const dtc of dtcDop.dtcs) {
    let label = dtc.shortName;
    if (dtc.displayTroubleCode) {
      label += " (" + dtc.displayTroubleCode;
      if (dtc.text && dtc.text.trim() !== "") {
        label += ": " + dtc.text;
      }
      label += ")";
    } else if (dtc.text && dtc.text.trim() !== "") {
      label += " (" + dtc.text + ")";
    }
    options.push(label);
  }
  return options.length === 0 ? null : options;
}

function itemTemplate(
  _fieldName: string,
  itemStruct: BasicStructure,
  depth: number,
): ParamField {
  return {
    shortName: "item",
    longName: itemStruct.shortName,
    parameterType: "ITEM",
    required: false,
    editable: true,
    valueType: "STRUCT",
    unit: null,
    defaultValue: null,
    note: null,
    fixedValue: null,
    options: null,
    children: structFieldsOf(itemStruct, depth + 1),
    cases: null,
    item: null,
    fixedItems: null,
  };
}

// ---- encode ----

export function encode(
  db: OdxDatabase,
  serviceId: string,
  values: Record<string, unknown>,
  target: EncodeTarget = "REQUEST",
  responseIndex?: number,
  codedRequest?: string,
): EncodeResult {
  const service = resolveService(db, serviceId);
  switch (target) {
    case "REQUEST":
      return encodeRequest(service, values);
    case "POSITIVE_RESPONSE":
      return encodeResponse(service, true, values, responseIndex ?? 0, codedRequest);
    case "NEGATIVE_RESPONSE":
      return encodeResponse(service, false, values, responseIndex ?? 0, codedRequest);
    default:
      throw new Error("Unknown encode target: " + target);
  }
}

function encodeRequest(
  service: DiagService,
  rawValues: Record<string, unknown>,
): EncodeResult {
  if (!service.request) {
    return { hex: "", byteLength: 0 };
  }
  const values = structFields([...service.request.parameters], rawValues, service.shortName);
  const pdu = service.encodeRequest(values);
  return { hex: hex(pdu), byteLength: pdu.length };
}

function encodeResponse(
  service: DiagService,
  positive: boolean,
  rawValues: Record<string, unknown>,
  index: number,
  codedRequestHex: string | undefined,
): EncodeResult {
  const kind = positive ? "positive" : "negative";
  const responses = positive ? service.positiveResponses : service.negativeResponses;
  if (index < 0 || index >= responses.size) {
    throw new Error(
      `No ${kind} response #${index} for ${service.shortName} (it has ${responses.size})`,
    );
  }
  const response = responses.get(index);
  const reqBytes = optionalHex(codedRequestHex);
  const values = structFields(
    [...response.parameters],
    rawValues,
    `${kind} response '${response.shortName}'`,
  );
  const pdu = positive
    ? service.encodePositiveResponse(reqBytes, index, values)
    : service.encodeNegativeResponse(reqBytes, index, values);
  return { hex: hex(pdu), byteLength: pdu.length };
}

function structFields(
  parameters: Parameter[],
  rawValues: Record<string, unknown> | null | undefined,
  owner: string,
): Map<string, OdxValue> {
  const byName = new Map<string, Parameter>();
  for (const param of parameters) {
    byName.set(param.shortName, param);
  }
  const values = new Map<string, OdxValue>();
  if (rawValues) {
    for (const [key, raw] of Object.entries(rawValues)) {
      if (isBlank(raw)) continue;
      const param = byName.get(key);
      if (!param) {
        throw new Error(`Unknown parameter '${key}' for ${owner}`);
      }
      values.set(key, toOdxValue(param, raw));
    }
  }
  for (const param of parameters) {
    if (!values.has(param.shortName) && required(param) && isStructure(dopOf(param))) {
      values.set(param.shortName, OdxValues.struct(new Map()));
    }
  }
  return values;
}

function toOdxValue(param: Parameter, raw: unknown): OdxValue {
  if (isTableStruct(param)) {
    return tableStructValue(param, raw);
  }

  const dopBase = dopOf(param);
  if (isStructure(dopBase)) {
    return OdxValues.struct(
      structValueOf(dopBase, raw, `structure '${param.shortName}'`),
    );
  }
  if (isMultiplexer(dopBase)) {
    return muxValue(dopBase, raw, param.shortName);
  }
  if (isField(dopBase) && dopBase.structure !== null) {
    return fieldValue(dopBase, raw, param.shortName);
  }
  if (isDtcDop(dopBase)) {
    return dtcValue(raw, param.shortName);
  }

  const dop = simpleDop(dopBase);
  if (!dop) {
    throw new Error(
      `Parameter '${param.shortName}' has a complex value that cannot be entered here yet.`,
    );
  }
  return scalarValue(dop, param.shortName, raw);
}

function scalarValue(
  dop: DataObjectProperty,
  paramName: string,
  raw: unknown,
): OdxValue {
  if (typeof raw !== "string") {
    throw new Error(
      `Parameter '${paramName}' expects a scalar value, not an object.`,
    );
  }
  const text = raw.trim();
  const pt = dop.physicalType;
  if (!pt) {
    throw new Error(`Parameter '${paramName}' has no physical type.`);
  }
  return parsePhysicalValue(text, pt.baseDataType, paramName);
}

function parsePhysicalValue(
  text: string,
  baseDataType: string,
  paramName: string,
): OdxValue {
  switch (baseDataType) {
    case "A_INT32":
    case "A_UINT32": {
      const trimmed = text.trim();
      let n: number;
      if (trimmed.startsWith("0x") || trimmed.startsWith("0X")) {
        n = parseInt(trimmed.substring(2), 16);
      } else if (trimmed.startsWith("-0x") || trimmed.startsWith("-0X")) {
        n = -parseInt(trimmed.substring(3), 16);
      } else {
        n = parseInt(trimmed, 10);
      }
      if (isNaN(n)) {
        throw new Error(
          `Could not parse value '${text}' for parameter '${paramName}'.`,
        );
      }
      return OdxValues.int(n);
    }
    case "A_FLOAT32":
    case "A_FLOAT64": {
      const n = parseFloat(text);
      if (isNaN(n)) {
        throw new Error(
          `Could not parse value '${text}' for parameter '${paramName}'.`,
        );
      }
      return OdxValues.float(n);
    }
    case "A_BYTEFIELD": {
      const cleaned = text.replace(/0[xX]/g, "").replace(/[^0-9a-fA-F]/g, "");
      if (cleaned.length % 2 !== 0) {
        throw new Error(
          `Byte field value for '${paramName}' has odd number of hex digits.`,
        );
      }
      const bytes = new Uint8Array(cleaned.length / 2);
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(cleaned.substring(i * 2, i * 2 + 2), 16);
      }
      return OdxValues.bytes(bytes);
    }
    case "A_ASCIISTRING":
    case "A_UTF8STRING":
    case "A_UNICODE2STRING":
      return OdxValues.text(text);
    default:
      return OdxValues.text(text);
  }
}

function dtcValue(raw: unknown, paramName: string): OdxValue {
  if (typeof raw !== "string") {
    throw new Error(
      `Parameter '${paramName}' expects a DTC value (short name or trouble code), not an object.`,
    );
  }
  let trimmed = raw.trim();
  const paren = trimmed.indexOf(" (");
  if (paren >= 0) {
    trimmed = trimmed.substring(0, paren);
  }
  if (trimmed.startsWith("0x") || trimmed.startsWith("0X")) {
    const n = parseInt(trimmed.substring(2), 16);
    if (!isNaN(n)) return OdxValues.int(n);
  }
  const n = parseInt(trimmed, 10);
  if (!isNaN(n)) return OdxValues.int(n);
  return OdxValues.text(trimmed);
}

function structValueOf(
  struct: BasicStructure,
  raw: unknown,
  owner: string,
): Map<string, OdxValue> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`${owner} needs an object of sub-values, not a scalar.`);
  }
  return structFields(
    [...struct.parameters],
    raw as Record<string, unknown>,
    owner,
  );
}

function muxValue(mux: Multiplexer, raw: unknown, paramName: string): OdxValue {
  const chosen = caseSelection(raw, paramName, "multiplexer");
  let structure: Structure | null = null;
  for (const c of mux.cases) {
    if (c.shortName === chosen.name) {
      structure = c.structure;
      break;
    }
  }
  if (!structure && mux.defaultCase && mux.defaultCase.shortName === chosen.name) {
    structure = mux.defaultCase.structure;
  }
  if (!structure) {
    return OdxValues.list([OdxValues.text(chosen.name), OdxValues.NULL]);
  }
  const content = structValueOf(
    structure,
    chosen.content,
    `multiplexer case '${chosen.name}'`,
  );
  return OdxValues.list([OdxValues.text(chosen.name), OdxValues.struct(content)]);
}

function tableStructValue(param: TableStructParameter, raw: unknown): OdxValue {
  const chosen = caseSelection(raw, param.shortName, "table-struct");
  const table = param.table();
  let row: TableRow | null = null;
  if (table) {
    for (const r of table.tableRows) {
      if (r.shortName === chosen.name) {
        row = r;
        break;
      }
    }
  }
  if (!row) {
    throw new Error(
      `Table-struct '${param.shortName}' has no row named '${chosen.name}'.`,
    );
  }
  let content: OdxValue;
  if (row.structure) {
    content = OdxValues.struct(
      structValueOf(row.structure, chosen.content, `table row '${chosen.name}'`),
    );
  } else if (row.dop && row.dop.dopType === "DOP") {
    content = scalarValue(
      row.dop as DataObjectProperty,
      `${param.shortName} row '${chosen.name}'`,
      chosen.content,
    );
  } else {
    content = OdxValues.NULL;
  }
  return OdxValues.list([OdxValues.text(chosen.name), content]);
}

function fieldValue(fieldDop: Field, raw: unknown, paramName: string): OdxValue {
  if (!Array.isArray(raw)) {
    throw new Error(
      `Field '${paramName}' needs a list of items, not a single value.`,
    );
  }
  const itemStruct = fieldDop.structure!;
  const out: OdxValue[] = [];
  for (let i = 0; i < raw.length; i++) {
    out.push(
      OdxValues.struct(
        structValueOf(itemStruct, raw[i], `item ${i} of field '${paramName}'`),
      ),
    );
  }
  return OdxValues.list(out);
}

function caseSelection(
  raw: unknown,
  paramName: string,
  kind: string,
): { name: string; content: unknown } {
  if (
    !Array.isArray(raw) ||
    raw.length !== 2 ||
    typeof raw[0] !== "string"
  ) {
    throw new Error(
      `Value for ${kind} '${paramName}' must be a [caseName, content] pair.`,
    );
  }
  return { name: raw[0], content: raw[1] };
}

function isBlank(raw: unknown): boolean {
  return (
    raw == null ||
    (typeof raw === "string" && raw.trim() === "") ||
    (typeof raw === "object" && !Array.isArray(raw) && Object.keys(raw as object).length === 0)
  );
}

// ---- decode ----

export function decode(
  db: OdxDatabase,
  serviceId: string,
  hexInput: string,
  requestHex?: string,
  scope?: "LAYER" | "SERVICE",
): DecodeResult {
  const bytes = parseHex(hexInput);
  let messages: Message[];
  if (scope === "SERVICE") {
    messages = [resolveService(db, serviceId).decodeMessage(bytes)];
  } else {
    const layer = resolveLayer(db, serviceId);
    messages =
      requestHex && requestHex.trim() !== ""
        ? layer.decodeResponse(bytes, parseHex(requestHex))
        : layer.decode(bytes);
  }
  const out: DecodedMessage[] = [];
  for (const message of messages) {
    out.push(decoded(message));
  }
  return { hex: hex(bytes), messages: out };
}

function decoded(message: Message): DecodedMessage {
  const codingObject = message.codingObject;
  const service = message.service;

  const codingParams = findCodingParams(service, codingObject.shortName);
  const paramsByName = new Map<string, Parameter>();
  if (codingParams) {
    for (const p of codingParams) {
      paramsByName.set(p.shortName, p);
    }
  }

  const params: DecodedParam[] = [];
  for (const [name, value] of message.values) {
    const param = paramsByName.get(name) ?? null;
    const isHex = param !== null && displaysHex(param);
    params.push({
      name,
      value: formatValue(value, isHex),
      bytePosition: param?.bytePosition ?? null,
      bitPosition: param?.bitPosition ?? null,
      bitLength: param?.staticBitLength() ?? null,
    });
  }

  return {
    service: service.shortName,
    serviceLongName: service.longName,
    codingObject: codingObject.shortName,
    codingObjectType: codingObjectType(service, codingObject.shortName),
    parameters: params,
  };
}

function findCodingParams(
  service: DiagService,
  codingObjectName: string,
): Iterable<Parameter> | null {
  if (service.request && service.request.shortName === codingObjectName) {
    return service.request.parameters;
  }
  for (const r of service.positiveResponses) {
    if (r.shortName === codingObjectName) return r.parameters;
  }
  for (const r of service.negativeResponses) {
    if (r.shortName === codingObjectName) return r.parameters;
  }
  return null;
}

function codingObjectType(service: DiagService, codingObjectName: string): string {
  if (service.request && service.request.shortName === codingObjectName) {
    return "REQUEST";
  }
  for (const r of service.positiveResponses) {
    if (r.shortName === codingObjectName) return r.responseType;
  }
  for (const r of service.negativeResponses) {
    if (r.shortName === codingObjectName) return r.responseType;
  }
  return "UNKNOWN";
}

// ---- id resolution ----

function resolveService(db: OdxDatabase, serviceId: string): DiagService {
  if (!serviceId) throw new Error("Missing service id");
  const sep = serviceId.indexOf(SERVICE_SEP);
  if (!serviceId.startsWith(LAYER_PREFIX) || sep < 0) {
    throw new Error("Not a service id: " + serviceId);
  }
  const layerName = serviceId.substring(LAYER_PREFIX.length, sep);
  const serviceName = serviceId.substring(sep + SERVICE_SEP.length);
  const layer = layerNamed(db, layerName);
  const svc = layer.services.findByShortName(serviceName);
  if (!svc) throw new Error("Unknown service: " + serviceId);
  return svc;
}

function resolveLayer(db: OdxDatabase, serviceId: string): DiagLayer {
  if (!serviceId || !serviceId.startsWith(LAYER_PREFIX)) {
    throw new Error("Not a service id: " + serviceId);
  }
  const sep = serviceId.indexOf(SERVICE_SEP);
  const layerName = serviceId.substring(
    LAYER_PREFIX.length,
    sep < 0 ? serviceId.length : sep,
  );
  return layerNamed(db, layerName);
}

function layerNamed(db: OdxDatabase, layerName: string): DiagLayer {
  for (const layer of db.diagLayers) {
    if (layer.shortName === layerName) return layer;
  }
  throw new Error("Unknown layer: " + layerName);
}

// ---- parameter projection helpers ----

function dopOf(param: Parameter): DopBase | null {
  return "dop" in param ? (param as ParameterWithDop).dop : null;
}

function simpleDop(dop: DopBase | null): DataObjectProperty | null {
  return dop && dop.dopType === "DOP" ? (dop as DataObjectProperty) : null;
}

function settable(param: Parameter): boolean {
  try {
    return param.isSettable;
  } catch {
    return false;
  }
}

function required(param: Parameter): boolean {
  try {
    return param.isRequired;
  } catch {
    return false;
  }
}

function valueType(
  _param: Parameter,
  isSettable: boolean,
  dop: DataObjectProperty | null,
): ParamField["valueType"] {
  if (dop && dop.physicalType) {
    switch (dop.physicalType.baseDataType) {
      case "A_INT32":
      case "A_UINT32":
        return "INT";
      case "A_FLOAT32":
      case "A_FLOAT64":
        return "FLOAT";
      case "A_ASCIISTRING":
      case "A_UTF8STRING":
      case "A_UNICODE2STRING":
        return "TEXT";
      case "A_BYTEFIELD":
        return "BYTES";
    }
  }
  return isSettable ? "COMPLEX" : "NONE";
}

function unitOf(dop: DataObjectProperty | null): string | null {
  if (!dop || !dop.unit) return null;
  return dop.unit.displayName ?? dop.unit.shortName;
}

function defaultValueOf(param: Parameter): string | null {
  if (isValue(param) && param.physicalDefaultValue != null) {
    return formatOdxInternalValue(param.physicalDefaultValue, displaysHex(param));
  }
  return null;
}

function fixedValueOf(param: Parameter): string | null {
  if (isCodedConst(param)) {
    return formatOdxInternalValue(param.codedValue, true);
  }
  if (isPhysConst(param)) {
    return formatOdxInternalValue(param.physicalConstantValue, displaysHex(param));
  }
  if (isNrcConst(param)) {
    const coded = param.codedValues;
    if (!coded || coded.length === 0) return null;
    return coded.map((v) => formatOdxInternalValue(v, true)).join(" | ");
  }
  return null;
}

function noteOf(
  param: Parameter,
  isSettable: boolean,
  dop: DataObjectProperty | null,
): string | null {
  if (param.parameterType === "MATCHING-REQUEST-PARAM") {
    return "copied from the request";
  }
  if (isSettable && !dop) {
    const complex = dopOf(param);
    if (isDtcDop(complex)) return null;
    if (isField(complex)) return "field of environment data — not editable here";
    return "environment-data value — not editable here";
  }
  return null;
}

function optionsOf(dop: DataObjectProperty | null): string[] | null {
  if (!dop || !dop.compuMethod) return null;
  const cm = dop.compuMethod;
  if (cm.category !== "TEXTTABLE" || !cm.compuInternalToPhys) return null;
  const labels = new Set<string>();
  for (const scale of cm.compuInternalToPhys.compuScales) {
    const constant = scale.compuConst;
    if (!constant) continue;
    const label = constant.vt ?? (constant.value !== null ? String(constant.value) : null);
    if (label && label.trim() !== "") {
      labels.add(label);
    }
  }
  return labels.size === 0 ? null : [...labels];
}

// ---- value formatting ----

function formatValue(value: OdxValue, isHex: boolean): string {
  if (isHex && value.type === "int") {
    return hexLiteral(value.value);
  }
  return formatOdxValue(value);
}

function formatOdxValue(value: OdxValue): string {
  switch (value.type) {
    case "int":
      return String(value.value);
    case "float":
      return formatDouble(value.value);
    case "text":
      return value.value;
    case "bytes":
      return hex(value.value);
    case "struct": {
      const parts: string[] = [];
      for (const [k, v] of value.fields) {
        parts.push(k + ": " + formatOdxValue(v));
      }
      return "{" + parts.join(", ") + "}";
    }
    case "list":
      return "[" + value.items.map(formatOdxValue).join(", ") + "]";
    case "null":
      return "";
  }
}

function formatOdxInternalValue(raw: unknown, isHex: boolean): string {
  if (typeof raw === "number") {
    if (isHex) return hexLiteral(raw);
    return String(raw);
  }
  if (typeof raw === "bigint") {
    if (isHex) return hexLiteral(raw);
    return String(raw);
  }
  if (raw instanceof Uint8Array) return hex(raw);
  if (raw == null) return "";
  return String(raw);
}

function hexLiteral(value: number | bigint): string {
  if (typeof value === "bigint") {
    const abs = value < 0n ? -value : value;
    const h = abs.toString(16).toUpperCase();
    const padded = h.length % 2 ? "0" + h : h;
    return (value < 0n ? "-0x" : "0x") + padded;
  }
  const abs = value < 0 ? -value : value;
  const h = abs.toString(16).toUpperCase();
  const padded = h.length % 2 ? "0" + h : h;
  return (value < 0 ? "-0x" : "0x") + padded;
}

function displaysHex(param: Parameter): boolean {
  if (isCodedConst(param)) return true;
  const dop = simpleDop(dopOf(param));
  return dop !== null && dop.physicalType !== null && dop.physicalType.displayRadix === "HEX";
}

function formatDouble(value: number): string {
  if (value === Math.trunc(value) && isFinite(value)) {
    return String(Math.trunc(value));
  }
  return String(value);
}

// ---- hex ----

function optionalHex(input: string | undefined | null): Uint8Array {
  if (!input || input.trim() === "") return new Uint8Array(0);
  return parseHex(input);
}

function parseHex(input: string): Uint8Array {
  if (!input) throw new Error("No bytes to decode.");
  const cleaned = input.replace(/0[xX]/g, "").replace(/[^0-9a-fA-F]/g, "");
  if (cleaned.length === 0) throw new Error("No bytes to decode.");
  if (cleaned.length % 2 !== 0) {
    throw new Error("Hex input has an odd number of digits: " + cleaned.length);
  }
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(cleaned.substring(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function hex(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) {
    s += ((b >> 4) & 0xf).toString(16).toUpperCase();
    s += (b & 0xf).toString(16).toUpperCase();
  }
  return s;
}

// ---- type guards ----

function isCodedConst(p: Parameter): p is CodedConstParameter {
  return p.parameterType === "CODED-CONST";
}
function isPhysConst(p: Parameter): p is PhysicalConstantParameter {
  return p.parameterType === "PHYS-CONST";
}
function isNrcConst(p: Parameter): p is NrcConstParameter {
  return p.parameterType === "NRC-CONST";
}
function isValue(p: Parameter): p is ValueParameter {
  return p.parameterType === "VALUE";
}
function isTableStruct(p: Parameter): p is TableStructParameter {
  return p.parameterType === "TABLE-STRUCT";
}
function isStructure(dop: DopBase | null): dop is Structure {
  return dop !== null && dop.dopType === "STRUCTURE";
}
function isMultiplexer(dop: DopBase | null): dop is Multiplexer {
  return dop !== null && dop.dopType === "MULTIPLEXER";
}
function isField(dop: DopBase | null): dop is Field {
  return dop !== null && dop.dopType === "FIELD";
}
function isStaticField(dop: DopBase | null): dop is StaticField {
  return isField(dop) && "fixedNumberOfItems" in dop;
}
function isDtcDop(dop: DopBase | null): dop is DtcDop {
  return dop !== null && dop.dopType === "DTC-DOP";
}
