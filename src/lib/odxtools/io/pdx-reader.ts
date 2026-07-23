/**
 * PDX file reader — unzips a .pdx archive and parses each .odx document.
 * Mirrors Python's load_pdx_file / PdxFile + Database.add_odx_xml_tree.
 */

import JSZip from "jszip";
import { parseXml, childText, allChildren, optionalAttr } from "./xml-parser";
import type { Database, OdxCategory, OdxDatabase, RawCategoryEntry } from "../database";
import type { OdxDocContext, OdxDocFragment, DocType } from "../model/types";
import {
  diagLayerContainerFromElement,
  type RawDiagLayerContainer,
} from "../diag/parsing";
import { refreshDatabase } from "../refresh";

const CATEGORY_TAGS: ReadonlySet<string> = new Set([
  "DIAG-LAYER-CONTAINER",
  "COMPARAM-SUBSET",
  "COMPARAM-SPEC",
  "ECU-CONFIG",
  "VEHICLE-INFO-SPEC",
  "FLASH",
  "MULTIPLE-ECU-JOB-SPEC",
  "FUNCTION-DICTIONARY",
]);

const CATEGORY_DOC_TYPE: Record<string, DocType> = {
  "DIAG-LAYER-CONTAINER": "CONTAINER",
  "COMPARAM-SUBSET": "COMPARAM-SUBSET",
  "COMPARAM-SPEC": "COMPARAM-SPEC",
  "ECU-CONFIG": "ECU-CONFIG",
  "VEHICLE-INFO-SPEC": "VEHICLE-INFO-SPEC",
  "FLASH": "FLASH",
  "MULTIPLE-ECU-JOB-SPEC": "MULTIPLE-ECU-JOB-SPEC",
  "FUNCTION-DICTIONARY": "FUNCTION-DICTIONARY",
};

function fileNameOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? path : path.substring(slash + 1);
}

function suffixOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0) return "";
  return fileName.substring(dot).toLowerCase();
}

function readModelVersion(root: Element): string | null {
  return optionalAttr(root, "MODEL-VERSION") ?? "2.0";
}

interface ParsedDocument {
  category: OdxCategory;
  shortName: string;
  modelVersion: string | null;
  categoryElement: Element;
  ctx: OdxDocContext;
}

function parseOdxDocument(xmlText: string): ParsedDocument | null {
  const doc = parseXml(xmlText);
  const root = doc.documentElement;
  const modelVersion = readModelVersion(root);

  const categoryElements = allChildren(root);
  if (categoryElements.length !== 1) return null;

  const categoryEl = categoryElements[0];
  const tag = categoryEl.tagName.toUpperCase();
  if (!CATEGORY_TAGS.has(tag)) return null;

  const shortName = childText(categoryEl, "SHORT-NAME") ?? "";
  const docType = CATEGORY_DOC_TYPE[tag] ?? "CONTAINER";
  const fragment: OdxDocFragment = { docName: shortName, docType };
  const ctx: OdxDocContext = {
    modelVersion,
    docFragments: [fragment],
  };

  return {
    category: tag as OdxCategory,
    shortName,
    modelVersion,
    categoryElement: categoryEl,
    ctx,
  };
}

function readIndexShortName(xmlText: string): string | null {
  try {
    const doc = parseXml(xmlText);
    return childText(doc.documentElement, "SHORT-NAME");
  } catch {
    return null;
  }
}

/**
 * Reads a PDX file (a ZIP archive containing .odx-* XML documents and an index.xml)
 * and returns the parsed Database.
 */
export async function readPdx(data: ArrayBuffer): Promise<OdxDatabase> {
  const zip = await JSZip.loadAsync(data);

  let databaseShortName: string | null = null;
  const odxEntries: { name: string; content: string }[] = [];

  const readPromises: Promise<void>[] = [];
  zip.forEach((relativePath, file) => {
    if (file.dir) return;
    const fileName = fileNameOf(relativePath);

    if (fileName.toLowerCase() === "index.xml") {
      readPromises.push(
        file.async("string").then((text) => {
          databaseShortName = readIndexShortName(text);
        }),
      );
    } else if (suffixOf(fileName).startsWith(".odx")) {
      readPromises.push(
        file.async("string").then((text) => {
          odxEntries.push({ name: relativePath, content: text });
        }),
      );
    }
  });
  await Promise.all(readPromises);

  const diagLayerContainers: RawDiagLayerContainer[] = [];
  const comparamSpecs: RawCategoryEntry[] = [];
  const comparamSubsets: RawCategoryEntry[] = [];
  const ecuConfigs: RawCategoryEntry[] = [];
  const vehicleInfoSpecs: RawCategoryEntry[] = [];
  const flashs: RawCategoryEntry[] = [];
  let modelVersion: string | null = null;

  for (const entry of odxEntries) {
    const parsed = parseOdxDocument(entry.content);
    if (!parsed) continue;

    modelVersion = parsed.modelVersion;
    const stub: RawCategoryEntry = {
      category: parsed.category,
      shortName: parsed.shortName,
      modelVersion: parsed.modelVersion,
    };

    switch (parsed.category) {
      case "DIAG-LAYER-CONTAINER":
        diagLayerContainers.push(
          diagLayerContainerFromElement(parsed.categoryElement, parsed.ctx),
        );
        break;
      case "COMPARAM-SPEC":
        comparamSpecs.push(stub);
        break;
      case "COMPARAM-SUBSET":
        comparamSubsets.push(stub);
        break;
      case "ECU-CONFIG":
        ecuConfigs.push(stub);
        break;
      case "VEHICLE-INFO-SPEC":
        vehicleInfoSpecs.push(stub);
        break;
      case "FLASH":
        flashs.push(stub);
        break;
    }
  }

  const db: Database = {
    shortName: databaseShortName ?? diagLayerContainers[0]?.shortName ?? "",
    modelVersion,
    diagLayerContainers,
    comparamSpecs,
    comparamSubsets,
    ecuConfigs,
    vehicleInfoSpecs,
    flashs,
  };

  const diagLayers = refreshDatabase(db);

  return {
    shortName: db.shortName,
    modelVersion: db.modelVersion,
    model: db,
    diagLayers,
  };
}
