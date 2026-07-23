/**
 * CompuMethod application — converts between physical and internal (coded) values.
 * Mirrors Java's CompuMethod.convertPhysicalToInternal / convertInternalToPhysical.
 */

import type {
  CompuMethod,
  LinearCompuMethod,
  CompuScale,
  Limit,
} from "./compu-method";

function limitComplies(
  value: number,
  limit: Limit | null,
  isUpper: boolean,
): boolean {
  if (!limit || limit.intervalType === "INFINITE" || limit.value === null)
    return true;
  if (isUpper) {
    return limit.intervalType === "OPEN"
      ? value < limit.value
      : value <= limit.value;
  }
  return limit.intervalType === "OPEN"
    ? value > limit.value
    : value >= limit.value;
}

function scaleApplies(value: number, scale: CompuScale): boolean {
  return (
    limitComplies(value, scale.lowerLimit, false) &&
    limitComplies(value, scale.upperLimit, true)
  );
}

function isLinear(cm: CompuMethod): cm is LinearCompuMethod {
  return cm.category === "LINEAR";
}

function evalRational(
  x: number,
  nums: readonly number[],
  dens: readonly number[],
): number {
  let num = 0;
  for (let i = nums.length - 1; i >= 0; i--) num = num * x + nums[i];
  let den = 0;
  for (let i = dens.length - 1; i >= 0; i--) den = den * x + dens[i];
  return den === 0 ? 0 : num / den;
}

export function physToInternal(
  physicalValue: unknown,
  cm: CompuMethod,
): unknown {
  switch (cm.category) {
    case "IDENTICAL":
      return physicalValue;

    case "LINEAR": {
      if (!isLinear(cm)) return physicalValue;
      const { factor, offset, denominator } = cm.segment;
      const phys = Number(physicalValue);
      return Math.round((phys * denominator - offset) / factor);
    }

    case "TEXTTABLE": {
      const scales = cm.compuInternalToPhys?.compuScales ?? [];
      const physStr = String(physicalValue);
      for (const scale of scales) {
        if (scale.compuConst?.vt === physStr) {
          return scale.lowerLimit?.value ?? 0;
        }
      }
      const p2iScales = cm.compuPhysToInternal?.compuScales ?? [];
      for (const scale of p2iScales) {
        if (scale.compuConst?.vt === physStr) {
          return scale.lowerLimit?.value ?? 0;
        }
      }
      const asNum = Number(physicalValue);
      if (!Number.isNaN(asNum)) return asNum;
      throw new Error(
        `No texttable entry for physical value "${physStr}"`,
      );
    }

    case "SCALE-LINEAR": {
      const scales = cm.compuInternalToPhys?.compuScales ?? [];
      const phys = Number(physicalValue);
      for (const scale of scales) {
        const coeffs = scale.compuRationalCoeffs;
        if (!coeffs) continue;
        const o = coeffs.numerators[0] ?? 0;
        const f = coeffs.numerators[1] ?? 1;
        const d = coeffs.denominators[0] ?? 1;
        const internal = (phys * d - o) / f;
        if (scaleApplies(internal, scale)) return Math.round(internal);
      }
      if (scales.length > 0 && scales[0].compuRationalCoeffs) {
        const c = scales[0].compuRationalCoeffs!;
        return Math.round(
          (phys * (c.denominators[0] ?? 1) - (c.numerators[0] ?? 0)) /
            (c.numerators[1] ?? 1),
        );
      }
      return physicalValue;
    }

    case "TAB-INTP": {
      const scales = cm.compuInternalToPhys?.compuScales ?? [];
      const phys = Number(physicalValue);
      const pts = scales
        .map((s) => ({
          i: s.lowerLimit?.value ?? 0,
          p: s.compuConst?.value ?? 0,
        }))
        .sort((a, b) => a.p - b.p);
      if (pts.length === 0) return physicalValue;
      if (phys <= pts[0].p) return pts[0].i;
      if (phys >= pts[pts.length - 1].p) return pts[pts.length - 1].i;
      for (let j = 0; j < pts.length - 1; j++) {
        if (phys >= pts[j].p && phys <= pts[j + 1].p) {
          const t =
            (phys - pts[j].p) / (pts[j + 1].p - pts[j].p);
          return pts[j].i + t * (pts[j + 1].i - pts[j].i);
        }
      }
      return physicalValue;
    }

    case "RAT-FUNC":
    case "SCALE-RAT-FUNC": {
      const p2i = cm.compuPhysToInternal?.compuScales ?? [];
      const phys = Number(physicalValue);
      for (const scale of p2i) {
        if (!scaleApplies(phys, scale)) continue;
        const c = scale.compuRationalCoeffs;
        if (c)
          return Math.round(
            evalRational(phys, c.numerators, c.denominators),
          );
      }
      return physicalValue;
    }

    default:
      return physicalValue;
  }
}

export function internalToPhys(
  internalValue: unknown,
  cm: CompuMethod,
): unknown {
  switch (cm.category) {
    case "IDENTICAL":
      return internalValue;

    case "LINEAR": {
      if (!isLinear(cm)) return internalValue;
      const { factor, offset, denominator } = cm.segment;
      const internal = Number(internalValue);
      return (offset + factor * internal) / denominator;
    }

    case "TEXTTABLE": {
      const scales = cm.compuInternalToPhys?.compuScales ?? [];
      const internal = Number(internalValue);
      for (const scale of scales) {
        if (scaleApplies(internal, scale) && scale.compuConst?.vt != null) {
          return scale.compuConst.vt;
        }
      }
      return String(internalValue);
    }

    case "SCALE-LINEAR": {
      const scales = cm.compuInternalToPhys?.compuScales ?? [];
      const internal = Number(internalValue);
      for (const scale of scales) {
        if (!scaleApplies(internal, scale)) continue;
        const c = scale.compuRationalCoeffs;
        if (!c) continue;
        return (
          ((c.numerators[0] ?? 0) +
            (c.numerators[1] ?? 1) * internal) /
          (c.denominators[0] ?? 1)
        );
      }
      return internalValue;
    }

    case "TAB-INTP": {
      const scales = cm.compuInternalToPhys?.compuScales ?? [];
      const internal = Number(internalValue);
      const pts = scales
        .map((s) => ({
          i: s.lowerLimit?.value ?? 0,
          p: s.compuConst?.value ?? 0,
        }))
        .sort((a, b) => a.i - b.i);
      if (pts.length === 0) return internalValue;
      if (internal <= pts[0].i) return pts[0].p;
      if (internal >= pts[pts.length - 1].i)
        return pts[pts.length - 1].p;
      for (let j = 0; j < pts.length - 1; j++) {
        if (internal >= pts[j].i && internal <= pts[j + 1].i) {
          const t =
            (internal - pts[j].i) / (pts[j + 1].i - pts[j].i);
          return pts[j].p + t * (pts[j + 1].p - pts[j].p);
        }
      }
      return internalValue;
    }

    case "RAT-FUNC":
    case "SCALE-RAT-FUNC": {
      const i2p = cm.compuInternalToPhys?.compuScales ?? [];
      const internal = Number(internalValue);
      for (const scale of i2p) {
        if (!scaleApplies(internal, scale)) continue;
        const c = scale.compuRationalCoeffs;
        if (c)
          return evalRational(internal, c.numerators, c.denominators);
      }
      return internalValue;
    }

    default:
      return internalValue;
  }
}
