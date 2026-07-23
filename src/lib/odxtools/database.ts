/**
 * The Database model root — holds all parsed categories.
 * Mirrors Python's Database class.
 */

import type { RawDiagLayerContainer } from "./diag/parsing";
import type { HierarchyElement } from "./diag/types";

export type OdxCategory =
  | "DIAG-LAYER-CONTAINER"
  | "COMPARAM-SUBSET"
  | "COMPARAM-SPEC"
  | "ECU-CONFIG"
  | "VEHICLE-INFO-SPEC"
  | "FLASH"
  | "MULTIPLE-ECU-JOB-SPEC"
  | "FUNCTION-DICTIONARY";

/** Raw parsed category — tag + element + short name, before wiring. */
export interface RawCategoryEntry {
  readonly category: OdxCategory;
  readonly shortName: string;
  readonly modelVersion: string | null;
}

/** Category-level containers as parsed from the ODX documents. */
export interface Database {
  readonly shortName: string;
  readonly modelVersion: string | null;
  readonly diagLayerContainers: readonly RawDiagLayerContainer[];
  readonly comparamSpecs: readonly RawCategoryEntry[];
  readonly comparamSubsets: readonly RawCategoryEntry[];
  readonly ecuConfigs: readonly RawCategoryEntry[];
  readonly vehicleInfoSpecs: readonly RawCategoryEntry[];
  readonly flashs: readonly RawCategoryEntry[];
}

/** Diagnostic database — the public facade. */
export interface OdxDatabase {
  readonly shortName: string;
  readonly modelVersion: string | null;
  readonly model: Database;
  readonly diagLayers: readonly HierarchyElement[];
}
