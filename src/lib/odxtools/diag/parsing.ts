/**
 * Diagnostic layer parsing — requests, responses, services, and the container.
 * Mirrors Python's request.py, response.py, diagservice.py, diaglayercontainer.py.
 */

import {
  children,
  childText,
  optionalChild,
  optionalAttr,
} from "../io/xml-parser";
import {
  identifiableElementFromElement,
  odxLinkRefFromElement,
  type OdxDocContext,
  type OdxLinkRef,
  type OdxDocFragment,
} from "../model/types";
import {
  diagDataDictionarySpecFromElement,
  parametersFromElement,
  type RawDiagDataDictionarySpec,
  type RawParameter,
} from "../dd/parsing";

// ---- Request ----

export interface RawRequest {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: string | null;
  readonly parameters: readonly RawParameter[];
}

export function requestFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawRequest {
  const named = identifiableElementFromElement(el, ctx);
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    description: named.description?.text ?? null,
    parameters: parametersFromElement(el, ctx),
  };
}

// ---- Response ----

export type ResponseType = "POS-RESPONSE" | "NEG-RESPONSE" | "GLOBAL-NEG-RESPONSE";

export interface RawResponse {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: string | null;
  readonly responseType: ResponseType;
  readonly parameters: readonly RawParameter[];
}

export function responseFromElement(
  el: Element,
  ctx: OdxDocContext,
  responseType: ResponseType,
): RawResponse {
  const named = identifiableElementFromElement(el, ctx);
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    description: named.description?.text ?? null,
    responseType,
    parameters: parametersFromElement(el, ctx),
  };
}

// ---- DiagService ----

export interface RawDiagService {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: string | null;
  readonly semantic: string | null;
  readonly requestRef: OdxLinkRef | null;
  readonly posResponseRefs: readonly OdxLinkRef[];
  readonly negResponseRefs: readonly OdxLinkRef[];
  readonly functClassRefs: readonly OdxLinkRef[];
}

export function diagServiceFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawDiagService {
  const named = identifiableElementFromElement(el, ctx);

  const reqRefEl = optionalChild(el, "REQUEST-REF");
  const posRefsEl = optionalChild(el, "POS-RESPONSE-REFS");
  const negRefsEl = optionalChild(el, "NEG-RESPONSE-REFS");
  const fcRefsEl = optionalChild(el, "FUNCT-CLASS-REFS");

  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    description: named.description?.text ?? null,
    semantic: optionalAttr(el, "SEMANTIC"),
    requestRef: reqRefEl ? odxLinkRefFromElement(reqRefEl, ctx) : null,
    posResponseRefs: posRefsEl
      ? children(posRefsEl, "POS-RESPONSE-REF").map((r) =>
          odxLinkRefFromElement(r, ctx),
        )
      : [],
    negResponseRefs: negRefsEl
      ? children(negRefsEl, "NEG-RESPONSE-REF").map((r) =>
          odxLinkRefFromElement(r, ctx),
        )
      : [],
    functClassRefs: fcRefsEl
      ? children(fcRefsEl, "FUNCT-CLASS-REF").map((r) =>
          odxLinkRefFromElement(r, ctx),
        )
      : [],
  };
}

// ---- SingleEcuJob ----

export interface RawSingleEcuJob {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: string | null;
  readonly semantic: string | null;
}

export function singleEcuJobFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawSingleEcuJob {
  const named = identifiableElementFromElement(el, ctx);
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    description: named.description?.text ?? null,
    semantic: optionalAttr(el, "SEMANTIC"),
  };
}

function lastSegment(refId: string): string {
  const dot = refId.lastIndexOf(".");
  return dot >= 0 ? refId.substring(dot + 1) : refId;
}

// ---- Comparam Instance (COMPARAM-REF inside a layer) ----

export interface RawComparamInstance {
  readonly shortName: string;
  readonly ref: OdxLinkRef;
  readonly simpleValue: string | null;
  readonly complexValues: readonly string[];
  readonly protocolSnref: string | null;
}

function comparamInstanceFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawComparamInstance {
  const ref = odxLinkRefFromElement(el, ctx);
  const explicitName = childText(el, "SHORT-NAME");
  const shortName = explicitName ?? lastSegment(ref.refId);
  const simpleValue = childText(el, "SIMPLE-VALUE");

  const complexEl = optionalChild(el, "COMPLEX-VALUE");
  const complexValues = complexEl
    ? children(complexEl, "SIMPLE-VALUE").map(
        (v) => v.textContent?.trim() ?? "",
      )
    : [];

  const protSnref = optionalChild(el, "PROTOCOL-SNREF");
  const protocolSnref = protSnref
    ? optionalAttr(protSnref, "SHORT-NAME")
    : null;

  return { shortName, ref, simpleValue, complexValues, protocolSnref };
}

// ---- Parent Ref ----

export interface RawParentRef {
  readonly layerRef: OdxLinkRef;
  readonly notInheritedDiagComms: readonly string[];
  readonly notInheritedDops: readonly string[];
  readonly notInheritedTables: readonly string[];
  readonly notInheritedGlobalNegResponses: readonly string[];
  readonly notInheritedVariables: readonly string[];
}

function parentRefFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawParentRef {
  function snrefList(wrapperTag: string, itemTag: string, snrefTag: string): string[] {
    const container = optionalChild(el, wrapperTag);
    if (!container) return [];
    const result: string[] = [];
    for (const item of children(container, itemTag)) {
      const snref = optionalChild(item, snrefTag);
      if (snref) {
        const sn = optionalAttr(snref, "SHORT-NAME");
        if (sn) result.push(sn);
      }
    }
    return result;
  }

  return {
    layerRef: odxLinkRefFromElement(el, ctx),
    notInheritedDiagComms: snrefList(
      "NOT-INHERITED-DIAG-COMMS",
      "NOT-INHERITED-DIAG-COMM",
      "DIAG-COMM-SNREF",
    ),
    notInheritedDops: snrefList(
      "NOT-INHERITED-DOPS",
      "NOT-INHERITED-DOP",
      "DOP-BASE-SNREF",
    ),
    notInheritedTables: snrefList(
      "NOT-INHERITED-TABLES",
      "NOT-INHERITED-TABLE",
      "TABLE-SNREF",
    ),
    notInheritedGlobalNegResponses: snrefList(
      "NOT-INHERITED-GLOBAL-NEG-RESPONSES",
      "NOT-INHERITED-GLOBAL-NEG-RESPONSE",
      "GLOBAL-NEG-RESPONSE-SNREF",
    ),
    notInheritedVariables: snrefList(
      "NOT-INHERITED-VARIABLES",
      "NOT-INHERITED-VARIABLE",
      "VARIABLE-SNREF",
    ),
  };
}

// ---- Functional Class ----

export interface RawFunctionalClass {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
}

function functionalClassFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawFunctionalClass {
  const named = identifiableElementFromElement(el, ctx);
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
  };
}

// ---- Additional Audience ----

export interface RawAdditionalAudience {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
}

function additionalAudienceFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawAdditionalAudience {
  const named = identifiableElementFromElement(el, ctx);
  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
  };
}

// ---- State / StateChart / StateMachine (lightweight — just IDs + names) ----

export interface RawState {
  readonly odxId: string | null;
  readonly shortName: string;
}

export interface RawStateTransition {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly sourceSnref: string | null;
  readonly targetSnref: string | null;
}

export interface RawStateChart {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly states: readonly RawState[];
  readonly transitions: readonly RawStateTransition[];
}

function stateChartFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawStateChart {
  const named = identifiableElementFromElement(el, ctx);
  const statesEl = optionalChild(el, "STATES");
  const transEl = optionalChild(el, "STATE-TRANSITIONS");

  const states: RawState[] = statesEl
    ? children(statesEl, "STATE").map((s) => ({
        odxId: optionalAttr(s, "ID"),
        shortName: childText(s, "SHORT-NAME") ?? "",
      }))
    : [];

  const transitions: RawStateTransition[] = transEl
    ? children(transEl, "STATE-TRANSITION").map((t) => ({
        odxId: optionalAttr(t, "ID"),
        shortName: childText(t, "SHORT-NAME") ?? "",
        sourceSnref: optionalAttr(
          optionalChild(t, "SOURCE-SNREF") ?? t,
          "SHORT-NAME",
        ),
        targetSnref: optionalAttr(
          optionalChild(t, "TARGET-SNREF") ?? t,
          "SHORT-NAME",
        ),
      }))
    : [];

  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    states,
    transitions,
  };
}

// ---- DiagLayerRaw — the raw parsed data for a single diagnostic layer ----

export type DiagLayerType =
  | "PROTOCOL"
  | "FUNCTIONAL-GROUP"
  | "BASE-VARIANT"
  | "ECU-VARIANT"
  | "ECU-SHARED-DATA";

export interface RawDiagLayer {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: string | null;
  readonly variantType: DiagLayerType;

  readonly diagDataDictionarySpec: RawDiagDataDictionarySpec | null;
  readonly diagComms: readonly RawDiagService[];
  readonly singleEcuJobs: readonly RawSingleEcuJob[];
  readonly requests: readonly RawRequest[];
  readonly positiveResponses: readonly RawResponse[];
  readonly negativeResponses: readonly RawResponse[];
  readonly globalNegativeResponses: readonly RawResponse[];

  readonly parentRefs: readonly RawParentRef[];
  readonly comparamRefs: readonly RawComparamInstance[];
  readonly comparamSpecRef: OdxLinkRef | null;

  readonly functionalClasses: readonly RawFunctionalClass[];
  readonly additionalAudiences: readonly RawAdditionalAudience[];
  readonly stateCharts: readonly RawStateChart[];
}

function diagLayerFromElement(
  el: Element,
  ctx: OdxDocContext,
  variantType: DiagLayerType,
): RawDiagLayer {
  const named = identifiableElementFromElement(el, ctx);

  const diagCommsEl = optionalChild(el, "DIAG-COMMS");
  const diagComms: RawDiagService[] = [];
  const singleEcuJobs: RawSingleEcuJob[] = [];
  if (diagCommsEl) {
    for (const dc of children(diagCommsEl, "DIAG-SERVICE")) {
      diagComms.push(diagServiceFromElement(dc, ctx));
    }
    for (const job of children(diagCommsEl, "SINGLE-ECU-JOB")) {
      singleEcuJobs.push(singleEcuJobFromElement(job, ctx));
    }
  }

  const requestsEl = optionalChild(el, "REQUESTS");
  const requests = requestsEl
    ? children(requestsEl, "REQUEST").map((r) => requestFromElement(r, ctx))
    : [];

  const posRespEl = optionalChild(el, "POS-RESPONSES");
  const positiveResponses = posRespEl
    ? children(posRespEl, "POS-RESPONSE").map((r) =>
        responseFromElement(r, ctx, "POS-RESPONSE"),
      )
    : [];

  const negRespEl = optionalChild(el, "NEG-RESPONSES");
  const negativeResponses = negRespEl
    ? children(negRespEl, "NEG-RESPONSE").map((r) =>
        responseFromElement(r, ctx, "NEG-RESPONSE"),
      )
    : [];

  const globalNegRespEl = optionalChild(el, "GLOBAL-NEG-RESPONSES");
  const globalNegativeResponses = globalNegRespEl
    ? children(globalNegRespEl, "GLOBAL-NEG-RESPONSE").map((r) =>
        responseFromElement(r, ctx, "GLOBAL-NEG-RESPONSE"),
      )
    : [];

  const parentRefsEl = optionalChild(el, "PARENT-REFS");
  const parentRefs = parentRefsEl
    ? children(parentRefsEl, "PARENT-REF").map((r) =>
        parentRefFromElement(r, ctx),
      )
    : [];

  const comparamRefsEl = optionalChild(el, "COMPARAM-REFS");
  const comparamRefs = comparamRefsEl
    ? children(comparamRefsEl, "COMPARAM-REF").map((r) =>
        comparamInstanceFromElement(r, ctx),
      )
    : [];

  const comparamSpecRefEl = optionalChild(el, "COMPARAM-SPEC-REF");
  const comparamSpecRef = comparamSpecRefEl
    ? odxLinkRefFromElement(comparamSpecRefEl, ctx)
    : null;

  const fcEl = optionalChild(el, "FUNCT-CLASSS");
  const functionalClasses = fcEl
    ? children(fcEl, "FUNCT-CLASS").map((r) =>
        functionalClassFromElement(r, ctx),
      )
    : [];

  const aaEl = optionalChild(el, "ADDITIONAL-AUDIENCES");
  const additionalAudiences = aaEl
    ? children(aaEl, "ADDITIONAL-AUDIENCE").map((r) =>
        additionalAudienceFromElement(r, ctx),
      )
    : [];

  const smEl = optionalChild(el, "STATE-CHARTS");
  const stateCharts = smEl
    ? children(smEl, "STATE-CHART").map((r) =>
        stateChartFromElement(r, ctx),
      )
    : [];

  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    description: named.description?.text ?? null,
    variantType,
    diagDataDictionarySpec: diagDataDictionarySpecFromElement(el, ctx),
    diagComms,
    singleEcuJobs,
    requests,
    positiveResponses,
    negativeResponses,
    globalNegativeResponses,
    parentRefs,
    comparamRefs,
    comparamSpecRef,
    functionalClasses,
    additionalAudiences,
    stateCharts,
  };
}

// ---- DiagLayerContainer ----

export interface RawDiagLayerContainer {
  readonly odxId: string | null;
  readonly shortName: string;
  readonly longName: string | null;
  readonly description: string | null;
  readonly protocols: readonly RawDiagLayer[];
  readonly functionalGroups: readonly RawDiagLayer[];
  readonly baseVariants: readonly RawDiagLayer[];
  readonly ecuVariants: readonly RawDiagLayer[];
  readonly ecuSharedDatas: readonly RawDiagLayer[];
}

export function diagLayerContainerFromElement(
  el: Element,
  ctx: OdxDocContext,
): RawDiagLayerContainer {
  const named = identifiableElementFromElement(el, ctx);

  function layerContext(layerEl: Element): OdxDocContext {
    const layerSn = childText(layerEl, "SHORT-NAME") ?? "";
    const layerFrag: OdxDocFragment = { docName: layerSn, docType: "CONTAINER" };
    return {
      modelVersion: ctx.modelVersion,
      docFragments: [...ctx.docFragments, layerFrag],
    };
  }

  function parseLayers(
    parentTag: string,
    childTag: string,
    variantType: DiagLayerType,
  ): RawDiagLayer[] {
    const container = optionalChild(el, parentTag);
    if (!container) return [];
    return children(container, childTag).map((layerEl) =>
      diagLayerFromElement(layerEl, layerContext(layerEl), variantType),
    );
  }

  return {
    odxId: optionalAttr(el, "ID"),
    shortName: named.shortName,
    longName: named.longName,
    description: named.description?.text ?? null,
    protocols: parseLayers("PROTOCOLS", "PROTOCOL", "PROTOCOL"),
    functionalGroups: parseLayers("FUNCTIONAL-GROUPS", "FUNCTIONAL-GROUP", "FUNCTIONAL-GROUP"),
    baseVariants: parseLayers("BASE-VARIANTS", "BASE-VARIANT", "BASE-VARIANT"),
    ecuVariants: parseLayers("ECU-VARIANTS", "ECU-VARIANT", "ECU-VARIANT"),
    ecuSharedDatas: parseLayers("ECU-SHARED-DATAS", "ECU-SHARED-DATA", "ECU-SHARED-DATA"),
  };
}
