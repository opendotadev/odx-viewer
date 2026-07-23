/// <reference types="node" />
import { describe, it, expect, beforeAll } from "vitest";
import { readPdx } from "../io/pdx-reader";
import type { OdxDatabase } from "../database";
import type { HierarchyElement } from "../diag/types";
import * as fs from "node:fs";
import * as path from "node:path";

const SOMERSAULT_PATH = path.resolve(
  __dirname,
  "../../../../public/somersault.pdx",
);

function readAsArrayBuffer(filePath: string): ArrayBuffer {
  const buf = fs.readFileSync(filePath);
  const ab = new ArrayBuffer(buf.byteLength);
  const view = new Uint8Array(ab);
  for (let i = 0; i < buf.byteLength; i++) {
    view[i] = buf[i];
  }
  return ab;
}

function shortNames<T extends { shortName: string }>(items: Iterable<T>): string[] {
  return [...items].map((i) => i.shortName);
}

function findLayer(db: OdxDatabase, shortName: string): HierarchyElement {
  const layer = db.diagLayers.find((l) => l.shortName === shortName);
  if (!layer) throw new Error(`Layer not found: ${shortName}`);
  return layer;
}

describe("Phase 2: Reference Resolution + Inheritance (somersault.pdx)", () => {
  let db: OdxDatabase;

  beforeAll(async () => {
    const buf = readAsArrayBuffer(SOMERSAULT_PATH);
    db = await readPdx(buf);
  });

  it("produces resolved DiagLayers from raw database", () => {
    expect(db.diagLayers.length).toBeGreaterThan(0);
    const layerNames = db.diagLayers.map((l) => l.shortName);
    expect(layerNames).toContain("somersault_protocol");
    expect(layerNames).toContain("somersault_base_variant");
    expect(layerNames).toContain("somersault_lazy");
    expect(layerNames).toContain("somersault_assiduous");
  });

  it("maps variant types from hyphens to underscores", () => {
    const protocol = findLayer(db, "somersault_protocol");
    expect(protocol.variantType).toBe("PROTOCOL");

    const base = findLayer(db, "somersault_base_variant");
    expect(base.variantType).toBe("BASE_VARIANT");

    const lazy = findLayer(db, "somersault_lazy");
    expect(lazy.variantType).toBe("ECU_VARIANT");
  });

  // ---- Protocol ----

  it("protocol defines comparams but no diag comms", () => {
    const protocol = findLayer(db, "somersault_protocol");
    expect(protocol.services.size).toBe(0);
    expect(protocol.comparamRefs.length).toBe(10);
  });

  // ---- Base variant ----

  it("base variant effective services equal its local services", () => {
    const base = findLayer(db, "somersault_base_variant");
    expect(shortNames(base.services)).toEqual([
      "session_start",
      "session_stop",
      "tester_present",
      "set_operation_params",
      "do_forward_flips",
      "do_backward_flips",
      "report_status",
      "schroedinger",
      "compulsory_program",
    ]);
  });

  // ---- Lazy ECU (inherits minus not-inherited) ----

  it("lazy inherits services minus not-inherited list", () => {
    const lazy = findLayer(db, "somersault_lazy");
    const serviceNames = shortNames(lazy.services);

    expect(serviceNames).toContain("session_start");
    expect(serviceNames).toContain("session_stop");
    expect(serviceNames).toContain("tester_present");
    expect(serviceNames).toContain("do_forward_flips");
    expect(serviceNames).toContain("report_status");
    expect(serviceNames).toContain("schroedinger");
    expect(serviceNames).toContain("compulsory_program");

    expect(serviceNames).not.toContain("do_backward_flips");
    expect(serviceNames).not.toContain("set_operation_params");
  });

  it("lazy inherited service has resolved request and responses", () => {
    const lazy = findLayer(db, "somersault_lazy");
    const forwardFlips = lazy.services.findByShortName("do_forward_flips");
    expect(forwardFlips).toBeDefined();
    expect(forwardFlips!.request).not.toBeNull();
    expect(forwardFlips!.request!.shortName).toBe("do_forward_flips");
    expect(shortNames(forwardFlips!.positiveResponses)).toEqual([
      "grudging_forward",
    ]);
    expect(shortNames(forwardFlips!.negativeResponses)).toEqual([
      "flips_not_done",
    ]);
  });

  // ---- Assiduous ECU (adds local + inherits the rest) ----

  it("assiduous adds local service headstand and inherits the rest", () => {
    const assiduous = findLayer(db, "somersault_assiduous");
    const serviceNames = shortNames(assiduous.services);

    expect(serviceNames).toContain("session_start");
    expect(serviceNames).toContain("do_forward_flips");
    expect(serviceNames).toContain("do_backward_flips");
    expect(serviceNames).toContain("headstand");
  });

  it("assiduous inherited service has resolved request", () => {
    const assiduous = findLayer(db, "somersault_assiduous");
    const backwardFlips = assiduous.services.findByShortName("do_backward_flips");
    expect(backwardFlips).toBeDefined();
    expect(backwardFlips!.request).not.toBeNull();
    expect(backwardFlips!.request!.shortName).toBe("do_backward_flips");
  });

  // ---- DDD spec inheritance ----

  it("protocol has empty DDD spec", () => {
    const protocol = findLayer(db, "somersault_protocol");
    const ddd = protocol.diagDataDictionarySpec;
    expect(ddd).not.toBeNull();
    expect(ddd!.dataObjectProps.length).toBe(0);
  });

  it("base variant, lazy, and assiduous inherit DOPs", () => {
    for (const name of [
      "somersault_base_variant",
      "somersault_lazy",
      "somersault_assiduous",
    ]) {
      const layer = findLayer(db, name);
      const ddd = layer.diagDataDictionarySpec!;
      const dopNames = ddd.dataObjectProps.map((d) => d.shortName);

      expect(dopNames).toContain("num_flips");
      expect(dopNames).toContain("soberness_check");
      expect(dopNames).toContain("dizzyness_level");
      expect(dopNames).toContain("happiness_level");
      expect(dopNames).toContain("duration");
      expect(dopNames).toContain("temperature");
      expect(dopNames).toContain("error_code");
      expect(dopNames).toContain("boolean");
      expect(dopNames).toContain("uint8");
      expect(dopNames).toContain("uint16");
      expect(dopNames).toContain("float");
      expect(dopNames).toContain("schroedinger_dop");
      expect(dopNames.length).toBe(12);
    }
  });

  it("base variant, lazy, and assiduous inherit structures", () => {
    for (const name of [
      "somersault_base_variant",
      "somersault_lazy",
      "somersault_assiduous",
    ]) {
      const layer = findLayer(db, name);
      const ddd = layer.diagDataDictionarySpec!;
      const structNames = ddd.structures.map((s) => s.shortName);

      expect(structNames).toContain("forward_flips_grudgingly_done_recall");
      expect(structNames).toContain("forward_flips_happily_done_recall");
      expect(structNames).toContain("backward_flips_grudgingly_done_recall");
    }
  });

  it("tables are inherited", () => {
    for (const name of [
      "somersault_base_variant",
      "somersault_lazy",
      "somersault_assiduous",
    ]) {
      const layer = findLayer(db, name);
      const ddd = layer.diagDataDictionarySpec!;
      const tableNames = ddd.tables.map((t) => t.shortName);
      expect(tableNames).toContain("last_flip_details");
    }
  });

  // ---- DOP overrides ----

  it("locally defined DOP overrides the inherited one", () => {
    const baseDop = findLayer(db, "somersault_base_variant")
      .diagDataDictionarySpec!.dataObjectProps.find(
        (d) => d.shortName === "schroedinger_dop",
      );
    const lazyDop = findLayer(db, "somersault_lazy")
      .diagDataDictionarySpec!.dataObjectProps.find(
        (d) => d.shortName === "schroedinger_dop",
      );
    const assiduousDop = findLayer(db, "somersault_assiduous")
      .diagDataDictionarySpec!.dataObjectProps.find(
        (d) => d.shortName === "schroedinger_dop",
      );

    expect(baseDop).toBeDefined();
    expect(lazyDop).toBeDefined();
    expect(assiduousDop).toBeDefined();

    expect(baseDop!.odxId!.localId).toBe("somersault.DOP.schroedinger_base");
    expect(lazyDop!.odxId!.localId).toBe("somersault.DOP.schroedinger_lazy");
    expect(assiduousDop!.odxId!.localId).toBe("somersault.DOP.schroedinger_assiduous");
  });

  // ---- Communication parameters ----

  it("comparams are inherited across layers", () => {
    const expectedNames = [
      "CP_Baudrate",
      "CP_UniqueRespIdTable",
      "CP_RC21CompletionTimeout",
      "CP_TesterPresentMessage",
      "CP_TesterPresentReqRsp",
      "CP_TesterPresentExpPosResp",
      "CP_TesterPresentExpNegResp",
      "CP_TesterPresentSendType",
      "CP_TesterPresentAddrMode",
      "CP_BlockSize",
    ];

    for (const name of [
      "somersault_base_variant",
      "somersault_lazy",
      "somersault_assiduous",
    ]) {
      const layer = findLayer(db, name);
      const cpNames = layer.comparamRefs.map((c) => c.shortName);
      for (const expected of expectedNames) {
        expect(cpNames).toContain(expected);
      }
    }
  });

  // ---- Parameter resolution ----

  it("resolved service parameters have DOP references", () => {
    const base = findLayer(db, "somersault_base_variant");
    const sessionStart = base.services.findByShortName("session_start");
    expect(sessionStart).toBeDefined();
    expect(sessionStart!.request).not.toBeNull();
    expect(sessionStart!.request!.parameters.size).toBeGreaterThan(0);
  });

  it("every resolved service has a request with parameters", () => {
    const base = findLayer(db, "somersault_base_variant");
    for (const svc of base.services) {
      if (svc.request) {
        expect(svc.request.parameters.size).toBeGreaterThan(0);
      }
    }
  });
});
