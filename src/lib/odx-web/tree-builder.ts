/**
 * Projects a loaded OdxDatabase into a cycle-free TreeNode tree for the frontend.
 * Direct TS port of the Java TreeBuilder — no server round-trip needed.
 *
 * This replaces the GET /api/databases/{id}/tree endpoint.
 */

import type { OdxDatabase, Database, RawCategoryEntry } from "../odxtools";
import type {
  DiagLayer,
  HierarchyElement,
  DiagService,
  Request,
  Response,
  ComparamInstance,
} from "../odxtools/diag/types";
import type { Parameter, ParameterWithDop, CodedConstParameter, PhysicalConstantParameter, NrcConstParameter } from "../odxtools/parameter/types";
import type {
  DopBase,
  DataObjectProperty,
  BasicStructure,
  Structure,
  Multiplexer,
  Field,
  DtcDop,
  DiagnosticTroubleCode,
  Table,
  TableRow,
  DiagDataDictionarySpec,
  DiagCodedType,
  Unit,
} from "../odxtools/dd/types";
import type { PhysicalType } from "../odxtools/codec/types";
import type {
  CompuMethod,
  LinearCompuMethod,
  LinearSegment,
  TexttableCompuMethod,
  CompuScale,
  Limit,
  IntervalType,
} from "../odxtools/compumethod/compu-method";
import type { TreeNode } from "../../api";

const NODE_BUDGET = 50_000;
const MAX_DOP_DEPTH = 4;
const MAX_TABLE_ROWS = 64;

export function buildTree(db: OdxDatabase): TreeNode {
  let count = 0;

  function outOfBudget(): boolean {
    return count >= NODE_BUDGET;
  }

  function leaf(
    id: string,
    type: string,
    name: string,
    label: string | null,
    attributes: Record<string, unknown>,
  ): TreeNode {
    count++;
    return { id, type, name, label, attributes, children: [], hasChildren: false, truncated: false };
  }

  function withChildren(node: TreeNode, children: TreeNode[], truncated: boolean): TreeNode {
    return { ...node, children, hasChildren: children.length > 0, truncated };
  }

  function group(id: string, name: string, children: TreeNode[]): TreeNode {
    count++;
    return {
      id,
      type: "GROUP",
      name,
      label: null,
      attributes: {},
      children,
      hasChildren: children.length > 0,
      truncated: false,
    };
  }

  function put(attrs: Record<string, unknown>, key: string, value: unknown): void {
    if (value != null && !(typeof value === "string" && value.trim() === "")) {
      attrs[key] = value;
    }
  }

  // ---- address comparams ----

  function addressLabel(shortName: string): string | null {
    switch (shortName) {
      case "CP_CanPhysReqId":
      case "CP_CanPhysReqExtAddr":
        return "Physical request CAN id";
      case "CP_CanRespUSDTId":
        return "Response CAN id";
      case "CP_CanRespUUDTId":
        return "Response CAN id (UUDT)";
      case "CP_CanFuncReqId":
        return "Functional request CAN id";
      case "CP_EcuLogicalAddress":
        return "Logical address";
      case "CP_DoIPLogicalEcuAddress":
        return "DoIP ECU address";
      case "CP_DoIPLogicalFunctionalAddress":
        return "DoIP functional address";
      case "CP_DoIPLogicalGatewayAddress":
        return "DoIP gateway address";
      case "CP_DoIPLogicalTesterAddress":
        return "DoIP tester address";
      default:
        return null;
    }
  }

  function formatAddress(raw: string): string {
    const trimmed = raw.trim();
    const v = parseInt(trimmed, 10);
    if (!isNaN(v)) {
      return padHex(v) + " (" + v + ")";
    }
    return trimmed;
  }

  function addAddressComparams(attrs: Record<string, unknown>, layer: HierarchyElement): void {
    let refs: ComparamInstance[];
    try {
      refs = layer.comparamRefs;
    } catch {
      return;
    }
    for (const ref of refs) {
      const label = addressLabel(ref.shortName);
      if (!label || !ref.value || ref.value.trim() === "") continue;
      let key = label;
      if (attrs[key] !== undefined && ref.protocolSnref) {
        key = label + " (" + ref.protocolSnref + ")";
      }
      put(attrs, key, formatAddress(ref.value));
    }
  }

  // ---- fixed values & SID ----

  function padHex(v: number): string {
    const abs = v < 0 ? -v : v;
    const h = abs.toString(16).toUpperCase();
    const padded = h.length % 2 ? "0" + h : h;
    return (v < 0 ? "-0x" : "0x") + padded;
  }

  function hexOrText(value: unknown): string | null {
    if (typeof value === "number") {
      return padHex(value);
    }
    return value == null ? null : String(value);
  }

  function fixedValueText(p: Parameter): string | null {
    if (isCodedConst(p)) {
      return hexOrText(p.codedValue);
    }
    if (isPhysConst(p)) {
      const value = p.physicalConstantValue;
      return value == null ? null : num(value);
    }
    if (isNrcConst(p)) {
      const coded = p.codedValues;
      if (!coded || coded.length === 0) return null;
      return coded.map((v) => hexOrText(v)).join(" | ");
    }
    return null;
  }

  function requestSid(request: Request | null): string | null {
    if (!request) return null;
    for (const p of request.parameters) {
      if (isCodedConst(p) && typeof p.codedValue === "number") {
        return padHex(p.codedValue);
      }
    }
    return null;
  }

  // ---- coding attrs ----

  function codingAttrs(
    a: Record<string, unknown>,
    dct: DiagCodedType | null,
    pt: PhysicalType | null,
    cm: CompuMethod | null,
    unit: Unit | null,
  ): void {
    if (dct) {
      put(a, "codedType", dct.dctType);
      put(a, "codedBaseType", dct.baseDataType);
      put(a, "bitLength", dct.bitLength);
    }
    if (pt) {
      put(a, "physicalType", pt.baseDataType);
      put(a, "displayRadix", pt.displayRadix);
      put(a, "precision", pt.precision);
    }
    if (cm && cm.category) {
      put(a, "compuCategory", cm.category);
    }
    compuDetails(a, cm);
    if (unit) {
      put(a, "unit", unit.displayName ?? unit.shortName);
    }
  }

  function compuDetails(a: Record<string, unknown>, cm: CompuMethod | null): void {
    if (!cm) return;
    if (isLinearCompuMethod(cm)) {
      const segment = cm.segment;
      put(a, "compuFormula", linearFormula(segment));
      put(a, "physicalRange", range(segment.physicalLowerLimit, segment.physicalUpperLimit));
    } else if (isTexttableCompuMethod(cm)) {
      put(a, "valueTable", valueTable(cm));
    }
  }

  function linearFormula(segment: LinearSegment): string {
    const { factor, offset, denominator } = segment;
    let numerator: string;
    if (factor === 0) {
      numerator = num(offset);
    } else {
      const term = factor === 1 ? "x" : num(factor) + "·x";
      if (offset === 0) {
        numerator = term;
      } else {
        numerator = offset > 0
          ? term + " + " + num(offset)
          : term + " − " + num(-offset);
      }
    }
    const body = denominator === 1 ? numerator : "(" + numerator + ") / " + num(denominator);
    return "phys = " + body;
  }

  function valueTable(texttable: TexttableCompuMethod): string | null {
    if (!texttable.compuInternalToPhys) return null;
    const parts: string[] = [];
    let shown = 0;
    let total = 0;
    for (const scale of texttable.compuInternalToPhys.compuScales) {
      const constant = scale.compuConst;
      if (!constant) continue;
      total++;
      if (shown >= MAX_TABLE_ROWS) continue;
      const text = constant.vt ?? String(constant.value);
      parts.push(scaleKey(scale) + " = " + text);
      shown++;
    }
    if (parts.length === 0) return null;
    let result = parts.join("\n");
    if (total > shown) {
      result += "\n… (+" + (total - shown) + " more)";
    }
    return result;
  }

  function scaleKey(scale: CompuScale): string {
    const lower = limitValue(scale.lowerLimit);
    const upper = limitValue(scale.upperLimit);
    if (lower != null && upper != null && lower !== upper) {
      return num(lower) + "–" + num(upper);
    }
    const single = lower ?? upper;
    return single != null ? num(single) : "*";
  }

  function range(lower: Limit | null, upper: Limit | null): string | null {
    const lo = limitValue(lower);
    const hi = limitValue(upper);
    if (lo == null && hi == null) return null;
    return (lo == null ? "*" : num(lo)) + " … " + (hi == null ? "*" : num(hi));
  }

  function limitValue(limit: Limit | null): number | null {
    if (!limit || limit.intervalType === ("INFINITE" as IntervalType)) return null;
    return limit.value;
  }

  // ---- node builders ----

  function buildParameter(p: Parameter, id: string, depth: number): TreeNode {
    const attrs: Record<string, unknown> = {};
    put(attrs, "parameterType", p.parameterType);
    put(attrs, "fixedValue", fixedValueText(p));
    put(attrs, "semantic", p.semantic);
    put(attrs, "bytePosition", p.bytePosition);
    put(attrs, "bitPosition", p.bitPosition);
    put(attrs, "bitLength", p.staticBitLength());
    put(attrs, "required", p.isRequired);
    put(attrs, "longName", p.longName);

    const children: TreeNode[] = [];
    let truncated = false;
    if (isParameterWithDop(p) && p.dop && !outOfBudget()) {
      put(attrs, "dop", p.dop.shortName);
      const dopNode = buildDop(p.dop, id + "/dop:" + p.dop.shortName, depth + 1);
      if (dopNode) {
        children.push(dopNode);
      } else {
        truncated = true;
      }
    }
    return withChildren(leaf(id, "PARAM", p.shortName, p.longName, attrs), children, truncated);
  }

  function buildDop(dop: DopBase, id: string, depth: number): TreeNode | null {
    if (depth > MAX_DOP_DEPTH || outOfBudget()) return null;

    if (dop.dopType === "DOP") {
      const simple = dop as DataObjectProperty;
      const a: Record<string, unknown> = {};
      put(a, "longName", simple.longName);
      codingAttrs(a, simple.diagCodedType, simple.physicalType, simple.compuMethod, simple.unit);
      return withChildren(leaf(id, "DOP", simple.shortName, simple.longName, a), [], false);
    }

    if (dop.dopType === "STRUCTURE") {
      const structure = dop as BasicStructure;
      const a: Record<string, unknown> = {};
      put(a, "longName", structure.longName);
      put(a, "byteSize", structure.byteSize);
      const children: TreeNode[] = [];
      let truncated = false;
      for (const sub of structure.parameters) {
        if (outOfBudget()) { truncated = true; break; }
        children.push(buildParameter(sub, id + "/p:" + sub.shortName, depth));
      }
      return withChildren(leaf(id, "STRUCTURE", structure.shortName, structure.longName, a), children, truncated);
    }

    if (dop.dopType === "MULTIPLEXER") {
      return buildMultiplexer(dop as Multiplexer, id, depth);
    }

    if (dop.dopType === "FIELD") {
      const field = dop as Field;
      const a: Record<string, unknown> = {};
      put(a, "longName", field.longName);
      const children: TreeNode[] = [];
      let truncated = false;
      const item = field.structure;
      if (item) {
        const itemNode = buildDop(item, id + "/struct:" + item.shortName, depth + 1);
        if (itemNode) {
          children.push(itemNode);
        } else {
          truncated = true;
        }
      }
      return withChildren(leaf(id, "FIELD", field.shortName, field.longName, a), children, truncated);
    }

    // Other complex DOPs: show the node without descending.
    const a: Record<string, unknown> = {};
    put(a, "longName", dop.longName);
    return withChildren(leaf(id, "DOP", dop.shortName, dop.longName, a), [], false);
  }

  function buildMultiplexer(mux: Multiplexer, id: string, depth: number): TreeNode {
    const a: Record<string, unknown> = {};
    put(a, "longName", mux.longName);
    put(a, "bytePosition", mux.bytePosition);
    put(a, "visible", mux.isVisible);

    const children: TreeNode[] = [];
    let truncated = false;
    if (mux.switchKey?.dop) {
      const keyDop = mux.switchKey.dop;
      const keyNode = buildDop(keyDop, id + "/key:" + keyDop.shortName, depth + 1);
      if (keyNode) children.push(keyNode);
    }
    for (const muxCase of mux.cases) {
      if (outOfBudget()) { truncated = true; break; }
      children.push(buildMuxCase(muxCase.shortName, muxCase.structure, id + "/case:" + muxCase.shortName, depth));
    }
    const defaultCase = mux.defaultCase;
    if (defaultCase && !outOfBudget()) {
      children.push(buildMuxCase(defaultCase.shortName, defaultCase.structure, id + "/default:" + defaultCase.shortName, depth));
    }
    return withChildren(leaf(id, "MULTIPLEXER", mux.shortName, mux.longName, a), children, truncated);
  }

  function buildMuxCase(name: string, structure: Structure | null, id: string, depth: number): TreeNode {
    const children: TreeNode[] = [];
    let truncated = false;
    if (structure) {
      const structNode = buildDop(structure, id + "/struct:" + structure.shortName, depth + 1);
      if (structNode) {
        children.push(structNode);
      } else {
        truncated = true;
      }
    }
    return withChildren(leaf(id, "CASE", name, null, {}), children, truncated);
  }

  function buildParamHolder(
    _key: string,
    type: string,
    name: string,
    label: string | null,
    params: Iterable<Parameter>,
    id: string,
  ): TreeNode {
    const children: TreeNode[] = [];
    let truncated = false;
    for (const p of params) {
      if (outOfBudget()) { truncated = true; break; }
      children.push(buildParameter(p, id + "/p:" + p.shortName, 0));
    }
    const attrs: Record<string, unknown> = {};
    put(attrs, "longName", label);
    return withChildren(leaf(id, type, name, label, attrs), children, truncated);
  }

  function buildRequest(req: Request, id: string): TreeNode {
    return buildParamHolder(req.shortName, "REQUEST", req.shortName, null, req.parameters, id);
  }

  function buildResponses(
    into: TreeNode[],
    groupName: string,
    responses: Iterable<Response>,
    idPrefix: string,
  ): void {
    const nodes: TreeNode[] = [];
    for (const resp of responses) {
      if (outOfBudget()) break;
      nodes.push(buildParamHolder(
        resp.shortName,
        "RESPONSE",
        resp.shortName,
        resp.longName,
        resp.parameters,
        idPrefix + ":" + resp.shortName,
      ));
    }
    if (nodes.length > 0) {
      into.push(group(idPrefix + "-group", groupName + " (" + nodes.length + ")", nodes));
    }
  }

  function buildService(svc: DiagService, id: string): TreeNode {
    const attrs: Record<string, unknown> = {};
    put(attrs, "longName", svc.longName);
    put(attrs, "semantic", svc.semantic);
    put(attrs, "requestSid", requestSid(svc.request));
    put(attrs, "description", svc.description);

    const children: TreeNode[] = [];
    if (svc.request) {
      children.push(buildRequest(svc.request, id + "/request"));
    }
    buildResponses(children, "Positive Responses", svc.positiveResponses, id + "/pos");
    buildResponses(children, "Negative Responses", svc.negativeResponses, id + "/neg");

    return withChildren(leaf(id, "SERVICE", svc.shortName, svc.longName, attrs), children, false);
  }

  function buildDtcDop(dop: DtcDop, id: string): TreeNode {
    const a: Record<string, unknown> = {};
    put(a, "longName", dop.longName);
    put(a, "visible", dop.isVisible);
    put(a, "dtcCount", dop.dtcs.length);
    codingAttrs(a, dop.diagCodedType, dop.physicalType, dop.compuMethod, null);

    const codes: TreeNode[] = [];
    let truncated = false;
    for (const code of dop.dtcs) {
      if (outOfBudget()) { truncated = true; break; }
      codes.push(buildDtc(code, id + "/code:" + code.shortName));
    }
    return withChildren(leaf(id, "DTC-DOP", dop.shortName, dop.longName, a), codes, truncated);
  }

  function buildDtc(code: DiagnosticTroubleCode, id: string): TreeNode {
    const a: Record<string, unknown> = {};
    const display = code.displayTroubleCode;
    put(a, "code", display ?? padHex(code.troubleCode));
    put(a, "troubleCode", code.troubleCode);
    put(a, "text", code.text);
    put(a, "level", code.level);
    if (code.isTemporary) {
      put(a, "temporary", true);
    }
    return withChildren(leaf(id, "DTC", code.shortName, code.text, a), [], false);
  }

  function buildTable(t: Table, id: string): TreeNode {
    const a: Record<string, unknown> = {};
    put(a, "longName", t.longName);
    put(a, "keyDop", t.keyDop?.shortName ?? null);

    const rows: TreeNode[] = [];
    let truncated = false;
    for (const row of t.tableRows) {
      if (outOfBudget()) { truncated = true; break; }
      rows.push(buildTableRow(row, id + "/row:" + row.shortName));
    }
    return withChildren(leaf(id, "TABLE", t.shortName, t.longName, a), rows, truncated);
  }

  function buildTableRow(row: TableRow, id: string): TreeNode {
    const a: Record<string, unknown> = {};
    put(a, "longName", row.longName);
    put(a, "key", row.key);
    put(a, "semantic", row.semantic);

    const children: TreeNode[] = [];
    let truncated = false;
    const target = row.structure ?? row.dop;
    if (target && !outOfBudget()) {
      const targetNode = buildDop(target, id + "/dop:" + target.shortName, 1);
      if (targetNode) {
        children.push(targetNode);
      } else {
        truncated = true;
      }
    }
    return withChildren(leaf(id, "TABLE-ROW", row.shortName, row.longName, a), children, truncated);
  }

  function buildDataDictionary(spec: DiagDataDictionarySpec | null, id: string): TreeNode | null {
    if (!spec) return null;
    const groups: TreeNode[] = [];

    const dops: TreeNode[] = [];
    for (const dop of spec.dataObjectProps) {
      if (outOfBudget()) break;
      const a: Record<string, unknown> = {};
      put(a, "longName", dop.longName);
      codingAttrs(a, dop.diagCodedType, dop.physicalType, dop.compuMethod, dop.unit);
      dops.push(withChildren(leaf(id + "/dop:" + dop.shortName, "DOP", dop.shortName, dop.longName, a), [], false));
    }
    if (dops.length > 0) {
      groups.push(group(id + "/dops", "DOPs (" + dops.length + ")", dops));
    }

    const dtcDops: TreeNode[] = [];
    for (const dop of spec.dtcDops) {
      if (outOfBudget()) break;
      dtcDops.push(buildDtcDop(dop, id + "/dtc:" + dop.shortName));
    }
    if (dtcDops.length > 0) {
      groups.push(group(id + "/dtcDops", "DTC-DOPs (" + dtcDops.length + ")", dtcDops));
    }

    const structs: TreeNode[] = [];
    for (const s of spec.structures) {
      if (outOfBudget()) break;
      const node = buildDop(s, id + "/struct:" + s.shortName, 0);
      if (node) structs.push(node);
    }
    if (structs.length > 0) {
      groups.push(group(id + "/structs", "Structures (" + structs.length + ")", structs));
    }

    const tables: TreeNode[] = [];
    for (const t of spec.tables) {
      if (outOfBudget()) break;
      tables.push(buildTable(t, id + "/table:" + t.shortName));
    }
    if (tables.length > 0) {
      groups.push(group(id + "/tables", "Tables (" + tables.length + ")", tables));
    }

    if (groups.length === 0) return null;
    return group(id, "Diag Data Dictionary", groups);
  }

  function buildLayer(layer: DiagLayer, id: string): TreeNode {
    const attrs: Record<string, unknown> = {};
    put(attrs, "variantType", layer.variantType);
    put(attrs, "longName", layer.longName);
    if (isHierarchyElement(layer)) {
      addAddressComparams(attrs, layer);
    }

    const children: TreeNode[] = [];
    let truncated = false;

    // Services
    const services: TreeNode[] = [];
    for (const svc of layer.services) {
      if (outOfBudget()) { truncated = true; break; }
      services.push(buildService(svc, id + "/svc:" + svc.shortName));
    }
    if (services.length > 0 || truncated) {
      children.push(group(id + "/services", "Services (" + layer.services.size + ")", services));
    }

    // Diag data dictionary
    if (!outOfBudget()) {
      const ddd = buildDataDictionary(layer.diagDataDictionarySpec, id + "/ddd");
      if (ddd) children.push(ddd);
    }

    return withChildren(
      leaf(id, layer.variantType, layer.shortName, layer.longName, attrs),
      children,
      truncated,
    );
  }

  function addCategories(into: TreeNode[], model: Database): boolean {
    for (const spec of model.comparamSpecs) {
      if (outOfBudget()) return true;
      into.push(categoryLeaf(spec, "comparamSpec:" + spec.shortName, "COMPARAM_SPEC"));
    }
    for (const subset of model.comparamSubsets) {
      if (outOfBudget()) return true;
      into.push(categoryLeaf(subset, "comparamSubset:" + subset.shortName, "COMPARAM_SUBSET"));
    }
    for (const config of model.ecuConfigs) {
      if (outOfBudget()) return true;
      into.push(categoryLeaf(config, "ecuConfig:" + config.shortName, "ECU_CONFIG"));
    }
    for (const vis of model.vehicleInfoSpecs) {
      if (outOfBudget()) return true;
      into.push(categoryLeaf(vis, "vehicleInfo:" + vis.shortName, "VEHICLE_INFO"));
    }
    for (const flash of model.flashs) {
      if (outOfBudget()) return true;
      into.push(categoryLeaf(flash, "flash:" + flash.shortName, "FLASH"));
    }
    return false;
  }

  function categoryLeaf(entry: RawCategoryEntry, id: string, type: string): TreeNode {
    const attrs: Record<string, unknown> = {};
    put(attrs, "category", entry.category);
    return withChildren(leaf(id, type, entry.shortName, null, attrs), [], false);
  }

  // ---- build the root ----

  const attrs: Record<string, unknown> = {};
  put(attrs, "shortName", db.shortName);
  put(attrs, "modelVersion", db.modelVersion);
  put(attrs, "diagLayers", db.diagLayers.length);
  let serviceCount = 0;
  for (const layer of db.diagLayers) {
    serviceCount += layer.services.size;
  }
  put(attrs, "services", serviceCount);

  const children: TreeNode[] = [];
  let truncated = false;
  for (const layer of db.diagLayers) {
    if (outOfBudget()) { truncated = true; break; }
    children.push(buildLayer(layer, "layer:" + layer.shortName));
  }

  if (!truncated) {
    truncated = addCategories(children, db.model);
  }

  return withChildren(
    leaf("db:" + db.shortName, "DATABASE", db.shortName, null, attrs),
    children,
    truncated,
  );
}

// ---- tree utilities ----

/** Recursively find a node by id in the tree. */
export function findNode(root: TreeNode, id: string): TreeNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

/** Get the ancestor id chain from the root down to and including the target node. */
export function getNodePath(root: TreeNode, targetId: string): string[] | null {
  const path: string[] = [];

  function walk(node: TreeNode): boolean {
    path.push(node.id);
    if (node.id === targetId) return true;
    for (const child of node.children) {
      if (walk(child)) return true;
    }
    path.pop();
    return false;
  }

  return walk(root) ? path : null;
}

/**
 * Searches the tree for nodes matching a query string.
 * Matches on shortName and label (case-insensitive substring match).
 * Returns shallow copies (no children) ranked by relevance.
 */
export function searchTree(
  root: TreeNode,
  query: string,
  limit: number = 50,
): TreeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  interface Hit {
    node: TreeNode;
    score: number;
  }

  const hits: Hit[] = [];

  function walk(node: TreeNode): void {
    if (hits.length >= limit * 3) return;

    const nameMatch = node.name.toLowerCase().includes(q);
    const labelMatch = node.label ? node.label.toLowerCase().includes(q) : false;
    const sidMatch = typeof node.attributes?.requestSid === "string"
      && node.attributes.requestSid.toLowerCase().includes(q);
    const fixedMatch = typeof node.attributes?.fixedValue === "string"
      && node.attributes.fixedValue.toLowerCase().includes(q);
    const codeMatch = typeof node.attributes?.code === "string"
      && node.attributes.code.toLowerCase().includes(q);

    if (nameMatch || labelMatch || sidMatch || fixedMatch || codeMatch) {
      // Skip GROUP nodes from results — they're structural, not interesting.
      if (node.type !== "GROUP" && node.type !== "DATABASE") {
        let score = 0;
        if (nameMatch) {
          score += node.name.toLowerCase() === q ? 100 : node.name.toLowerCase().startsWith(q) ? 50 : 10;
        }
        if (labelMatch) score += 5;
        if (sidMatch || fixedMatch || codeMatch) score += 3;
        hits.push({ node, score });
      }
    }

    for (const child of node.children) {
      walk(child);
    }
  }

  walk(root);

  hits.sort((a, b) => b.score - a.score);

  return hits.slice(0, limit).map((h) => ({
    ...h.node,
    children: [],
    hasChildren: h.node.hasChildren,
  }));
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
function isParameterWithDop(p: Parameter): p is ParameterWithDop {
  return "dop" in p;
}
function isHierarchyElement(layer: DiagLayer): layer is HierarchyElement {
  return "comparamRefs" in layer;
}
function isLinearCompuMethod(cm: CompuMethod): cm is LinearCompuMethod {
  return cm.category === "LINEAR" && "segment" in cm;
}
function isTexttableCompuMethod(cm: CompuMethod): cm is TexttableCompuMethod {
  return cm.category === "TEXTTABLE";
}

function num(value: unknown): string {
  if (typeof value === "number") {
    if (value === Math.trunc(value) && isFinite(value)) {
      return String(Math.trunc(value));
    }
    return String(value);
  }
  return String(value);
}
