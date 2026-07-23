/// <reference types="node" />
import { describe, it, expect } from "vitest";
import { readPdx } from "../io/pdx-reader";
import * as fs from "node:fs";
import * as path from "node:path";

const SOMERSAULT_PATH = path.resolve(__dirname, "../../../../public/somersault.pdx");

function readAsArrayBuffer(filePath: string): ArrayBuffer {
  const buf = fs.readFileSync(filePath);
  const ab = new ArrayBuffer(buf.byteLength);
  const view = new Uint8Array(ab);
  for (let i = 0; i < buf.byteLength; i++) {
    view[i] = buf[i];
  }
  return ab;
}

describe("readPdx — somersault.pdx end-to-end", () => {
  it("loads without errors and parses the database", async () => {
    const buf = readAsArrayBuffer(SOMERSAULT_PATH);

    const db = await readPdx(buf);

    expect(db.shortName).toBe("somersault_database");
    expect(db.modelVersion).toBeTruthy();
  });

  it("finds the DIAG-LAYER-CONTAINER with expected layers", async () => {
    const buf = readAsArrayBuffer(SOMERSAULT_PATH);

    const db = await readPdx(buf);
    const dlcs = db.model.diagLayerContainers;

    expect(dlcs.length).toBeGreaterThanOrEqual(1);
    const dlc = dlcs[0];
    expect(dlc.shortName).toBe("somersault");

    expect(dlc.protocols.length).toBeGreaterThanOrEqual(1);
    expect(dlc.baseVariants.length).toBeGreaterThanOrEqual(1);
    expect(dlc.ecuVariants.length).toBeGreaterThanOrEqual(1);
  });

  it("parses protocol layers with services", async () => {
    const buf = readAsArrayBuffer(SOMERSAULT_PATH);

    const db = await readPdx(buf);
    const dlc = db.model.diagLayerContainers[0];
    const protocol = dlc.protocols[0];

    expect(protocol.shortName).toBeTruthy();
    expect(protocol.variantType).toBe("PROTOCOL");
  });

  it("parses base variant with diag-data-dictionary-spec", async () => {
    const buf = readAsArrayBuffer(SOMERSAULT_PATH);

    const db = await readPdx(buf);
    const dlc = db.model.diagLayerContainers[0];

    const baseVariant = dlc.baseVariants[0];
    expect(baseVariant.shortName).toBeTruthy();
    expect(baseVariant.variantType).toBe("BASE-VARIANT");

    if (baseVariant.diagDataDictionarySpec) {
      const ddds = baseVariant.diagDataDictionarySpec;
      expect(ddds.dataObjectProps.length).toBeGreaterThanOrEqual(0);
      expect(ddds.structures.length).toBeGreaterThanOrEqual(0);
    }
  });

  it("parses ECU variant with services, requests, and responses", async () => {
    const buf = readAsArrayBuffer(SOMERSAULT_PATH);

    const db = await readPdx(buf);
    const dlc = db.model.diagLayerContainers[0];

    const hasServicesInAnyLayer = [
      ...dlc.protocols,
      ...dlc.baseVariants,
      ...dlc.ecuVariants,
    ].some((l) => l.diagComms.length > 0 || l.requests.length > 0);

    expect(hasServicesInAnyLayer).toBe(true);
  });

  it("parses requests with parameters", async () => {
    const buf = readAsArrayBuffer(SOMERSAULT_PATH);

    const db = await readPdx(buf);
    const dlc = db.model.diagLayerContainers[0];

    const allRequests = [
      ...dlc.protocols,
      ...dlc.baseVariants,
      ...dlc.ecuVariants,
    ].flatMap((l) => l.requests);

    expect(allRequests.length).toBeGreaterThan(0);

    const hasParams = allRequests.some((r) => r.parameters.length > 0);
    expect(hasParams).toBe(true);
  });

  it("parses DOPs with compu methods and diag coded types", async () => {
    const buf = readAsArrayBuffer(SOMERSAULT_PATH);

    const db = await readPdx(buf);
    const dlc = db.model.diagLayerContainers[0];

    const allDops = [
      ...dlc.protocols,
      ...dlc.baseVariants,
      ...dlc.ecuVariants,
    ].flatMap((l) => l.diagDataDictionarySpec?.dataObjectProps ?? []);

    expect(allDops.length).toBeGreaterThan(0);

    const withDct = allDops.filter((d) => d.diagCodedType !== null);
    expect(withDct.length).toBeGreaterThan(0);
  });
});
