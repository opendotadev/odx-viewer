/**
 * Mirror of the backend's TreeNode DTO. With client-side parsing the full tree lives in memory,
 * so children are always populated (no lazy fetch needed).
 */
export interface TreeNode {
  id: string;
  type: string;
  name: string;
  label: string | null;
  attributes: Record<string, unknown>;
  children: TreeNode[];
  hasChildren: boolean;
  truncated: boolean;
}

/** What kind of input a {@link ParamField} renders, and the shape it posts back. */
export type ValueType =
  | "INT"
  | "FLOAT"
  | "TEXT"
  | "BYTES"
  | "STRUCT"
  | "MUX"
  | "TABLE"
  | "LIST"
  | "COMPLEX"
  | "NONE";

/** One selectable case (multiplexer) or row (table-struct) with the fields of its structure. */
export interface CaseOption {
  shortName: string;
  longName: string | null;
  fields: ParamField[];
}

/** One request parameter in a service's encode form (mirror of EncodeForm.ParamField). */
export interface ParamField {
  shortName: string;
  longName: string | null;
  parameterType: string;
  required: boolean;
  editable: boolean;
  valueType: ValueType;
  unit: string | null;
  defaultValue: string | null;
  note: string | null;
  /** The constant this parameter always carries (CODED-CONST / PHYS-CONST / NRC-CONST), or null. */
  fixedValue: string | null;
  options: string[] | null;
  /** Sub-fields when valueType is STRUCT; null otherwise. */
  children: ParamField[] | null;
  /** Selectable cases/rows when valueType is MUX or TABLE; null otherwise. */
  cases: CaseOption[] | null;
  /** The repeated item's field template when valueType is LIST; null otherwise. */
  item: ParamField | null;
  /** The required item count for a fixed-size LIST, or null when variable. */
  fixedItems: number | null;
}

/** One encodable response of a service (mirror of EncodeForm.ResponseForm). */
export interface ResponseForm {
  index: number;
  shortName: string;
  longName: string | null;
  responseType: string;
  parameters: ParamField[];
}

export interface EncodeForm {
  serviceId: string;
  serviceName: string;
  requestName: string | null;
  hasRequest: boolean;
  parameters: ParamField[];
  positiveResponses: ResponseForm[];
  negativeResponses: ResponseForm[];
}

/** What to encode: the request, or one of the service's positive/negative responses. */
export type EncodeTarget = "REQUEST" | "POSITIVE_RESPONSE" | "NEGATIVE_RESPONSE";

export interface EncodeResult {
  hex: string;
  byteLength: number;
}

export interface DecodedParam {
  name: string;
  value: string;
  /** Byte offset within the coding object, or null. */
  bytePosition: number | null;
  /** Bit offset within that byte, or null (treated as 0). */
  bitPosition: number | null;
  /** Static bit length, or null when not fixed. */
  bitLength: number | null;
}

export interface DecodedMessage {
  service: string;
  serviceLongName: string | null;
  codingObject: string;
  codingObjectType: string;
  parameters: DecodedParam[];
}

export interface DecodeResult {
  hex: string;
  messages: DecodedMessage[];
}

/** Whether a compared row is the same on both sides, differs, or exists on only one side. */
export type DiffStatus = "SAME" | "DIFFERENT" | "LEFT_ONLY" | "RIGHT_ONLY";

/**
 * One row of a compare: a named facet or parameter with its left/right rendering. A null value means
 * that side does not have the row (which is what LEFT_ONLY / RIGHT_ONLY convey).
 */
export interface CompareRow {
  name: string;
  left: string | null;
  right: string | null;
  status: DiffStatus;
}

/**
 * A side-by-side diff of two nodes of the same kind. {@link kind} is "SERVICE" (two diag services'
 * request parameters) or "LAYER" (two layers' service lists). {@link attributes} are the top-level
 * facet diffs; {@link parameters} are the per-parameter (service) or per-service (layer) diffs.
 */
export interface CompareResult {
  kind: "SERVICE" | "LAYER";
  leftId: string;
  rightId: string;
  leftLabel: string;
  rightLabel: string;
  attributes: CompareRow[];
  parameters: CompareRow[];
}

/** Extra parameters when encoding a response rather than the request. */
export interface EncodeOptions {
  target?: EncodeTarget;
  /** Which response of the chosen kind to encode (default 0). */
  responseIndex?: number;
  /** Triggering request bytes (hex) that MATCHING-REQUEST-PARAMs copy from. */
  codedRequest?: string;
}

/** How widely a decode matches: against the whole owning layer, or only the chosen service. */
export type DecodeScope = "LAYER" | "SERVICE";

/** A friendly message for any thrown error. */
export function formatError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
