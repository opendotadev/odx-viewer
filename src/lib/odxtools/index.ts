/**
 * odxtools-ts — TypeScript port of Python odxtools for client-side PDX/ODX parsing.
 *
 * Public API: loadPdx(file) → OdxDatabase
 *
 * All parsing happens in the browser — no server required.
 */

export type { OdxDatabase, Database, RawCategoryEntry } from "./database";
export type { OdxValue } from "./value/odx-value";
export type { CompuMethod } from "./compumethod/compu-method";
export { NamedItemList } from "./model/named-item-list";
export { OdxError, EncodeError, DecodeError } from "./exception/odx-error";
export type { RawDiagLayerContainer, RawDiagLayer, RawDiagService, RawRequest, RawResponse } from "./diag/parsing";
export type { DataObjectProperty, RawStructure, RawDiagDataDictionarySpec, RawParameter } from "./dd/parsing";
export type {
  DiagLayer,
  HierarchyElement,
  DiagService,
  Request,
  Response,
  Message,
  ComparamInstance,
  DiagLayerType,
} from "./diag/types";
export type {
  DiagDataDictionarySpec,
  DataObjectProperty as ResolvedDataObjectProperty,
  Structure as ResolvedStructure,
  DtcDop,
  Table as ResolvedTable,
  DopBase,
} from "./dd/types";
export type { Parameter } from "./parameter/types";

import { readPdx } from "./io/pdx-reader";
import type { OdxDatabase } from "./database";

/**
 * Load a PDX file and return the resolved database.
 * This is the main entry point — call it with a File from an <input> or drag-drop.
 */
export async function loadPdx(file: File): Promise<OdxDatabase> {
  const data = await file.arrayBuffer();
  return readPdx(data);
}
