/**
 * Diagnostic layer types — layers, services, requests, responses.
 * Mirrors Python's diag module.
 */

import type { OdxValue } from "../value/odx-value";
import type { OdxId } from "../model/types";
import type { DiagDataDictionarySpec } from "../dd/types";
import type { Parameter } from "../parameter/types";
import type { NamedItemList } from "../model/named-item-list";

/** The layer variant types ODX defines. */
export type DiagLayerType =
  | "PROTOCOL"
  | "FUNCTIONAL_GROUP"
  | "BASE_VARIANT"
  | "ECU_VARIANT"
  | "ECU_SHARED_DATA";

/** A request coding object. */
export interface Request {
  readonly shortName: string;
  readonly longName: string | null;
  readonly parameters: NamedItemList<Parameter>;
}

/** The response kind. */
export type ResponseType = "POS_RESPONSE" | "NEG_RESPONSE" | "GLOBAL_NEG_RESPONSE";

/** A response coding object. */
export interface Response {
  readonly shortName: string;
  readonly longName: string | null;
  readonly responseType: ResponseType;
  readonly parameters: NamedItemList<Parameter>;
}

/** A decoded message — the result of decoding a PDU. */
export interface Message {
  readonly service: DiagService;
  readonly codingObject: { shortName: string };
  readonly values: ReadonlyMap<string, OdxValue>;
}

/** A diagnostic service (one row in the service table). */
export interface DiagService {
  readonly odxId: OdxId | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: string | null;
  readonly semantic: string | null;
  readonly request: Request | null;
  readonly positiveResponses: NamedItemList<Response>;
  readonly negativeResponses: NamedItemList<Response>;

  encodeRequest(values: Map<string, OdxValue>): Uint8Array;
  encodePositiveResponse(
    codedRequest: Uint8Array,
    index: number,
    values: Map<string, OdxValue>,
  ): Uint8Array;
  encodeNegativeResponse(
    codedRequest: Uint8Array,
    index: number,
    values: Map<string, OdxValue>,
  ): Uint8Array;
  decodeMessage(pdu: Uint8Array): Message;
}

/** Communication parameter instance (a resolved comparam binding). */
export interface ComparamInstance {
  readonly shortName: string;
  readonly specRefId: string;
  readonly value: string | null;
  readonly protocolSnref: string | null;
}

/** A diagnostic layer (protocol, base variant, ECU variant, etc.). */
export interface DiagLayer {
  readonly odxId: OdxId | null;
  readonly shortName: string;
  readonly variantType: DiagLayerType;
  readonly longName: string | null;
  readonly services: NamedItemList<DiagService>;
  readonly diagDataDictionarySpec: DiagDataDictionarySpec | null;

  decode(pdu: Uint8Array): Message[];
  decodeResponse(response: Uint8Array, request: Uint8Array): Message[];
}

/** A hierarchy element — a layer with value inheritance via PARENT-REFs. */
export interface HierarchyElement extends DiagLayer {
  readonly comparamRefs: ComparamInstance[];
}
