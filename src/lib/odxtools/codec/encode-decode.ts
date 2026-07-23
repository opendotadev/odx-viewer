/**
 * Codec engine — bit-level encode/decode for parameters, DOPs, and structures.
 * Mirrors Java's EncodeState.emplaceAtomicValue, DecodeState.extractAtomicValue,
 * DiagCodedType subtypes, DataObjectProperty, CompositeCodecs, and Parameter subtypes.
 */

import { readBits, writeBits, ensureCapacity } from "./bit-ops";
import type { BaseDataType, EncodeState, DecodeState } from "./types";
import type {
  DiagCodedType,
  StandardLengthType,
  MinMaxLengthType,
  LeadingLengthInfoType,
  ParamLengthInfoType,
} from "./diag-coded-type";
import type {
  DataObjectProperty,
  Structure,
  DopBase,
  DtcDop,
} from "../dd/types";
import type {
  Parameter,
  CodedConstParameter,
  ValueParameter,
  PhysicalConstantParameter,
  NrcConstParameter,
  MatchingRequestParameter,
  LengthKeyParameter,
  ParameterWithDop,
} from "../parameter/types";
import { physToInternal, internalToPhys } from "../compumethod/conversion";
import { EncodeError, DecodeError } from "../exception/odx-error";

// ---- State factories ----

export function createEncodeState(
  initialSize = 0,
  triggeringRequest: Uint8Array | null = null,
): EncodeState {
  return {
    codedMessage: new Uint8Array(initialSize),
    cursorBitPosition: 0,
    originBitPosition: 0,
    lengthKeys: new Map(),
    isEndOfPdu: true,
    triggeringRequest,
  };
}

export function createDecodeState(codedMessage: Uint8Array): DecodeState {
  return {
    codedMessage: new Uint8Array(codedMessage),
    cursorBitPosition: 0,
    originBitPosition: 0,
    lengthKeys: new Map(),
  };
}

// ---- Cursor helpers ----

function cursorByte(state: { cursorBitPosition: number }): number {
  return Math.floor(state.cursorBitPosition / 8);
}

function cursorBit(state: { cursorBitPosition: number }): number {
  return state.cursorBitPosition % 8;
}

// ---- Byte swap for little-endian numeric values ----

function byteSwap(value: bigint, byteLength: number): bigint {
  if (byteLength <= 1) return value;
  let result = 0n;
  for (let i = 0; i < byteLength; i++) {
    const byte = (value >> BigInt(i * 8)) & 0xffn;
    result |= byte << BigInt((byteLength - 1 - i) * 8);
  }
  return result;
}

function isNumericType(t: BaseDataType): boolean {
  return (
    t === "A_INT32" ||
    t === "A_UINT32" ||
    t === "A_FLOAT32" ||
    t === "A_FLOAT64"
  );
}

function isStringType(t: BaseDataType): boolean {
  return (
    t === "A_ASCIISTRING" ||
    t === "A_UTF8STRING" ||
    t === "A_UNICODE2STRING"
  );
}

function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string") {
    if (value.startsWith("0x") || value.startsWith("0X"))
      return parseInt(value, 16);
    const n = Number(value);
    if (!Number.isNaN(n)) return n;
  }
  return 0;
}

// ---- Value ↔ BigInt conversion ----

function valueToBigInt(
  value: unknown,
  baseDataType: BaseDataType,
  bitLength: number,
): bigint {
  const mask = bitLength >= 64 ? ~0n : (1n << BigInt(bitLength)) - 1n;
  switch (baseDataType) {
    case "A_INT32": {
      const n = toNumber(value);
      if (n < 0) return ((1n << BigInt(bitLength)) + BigInt(n)) & mask;
      return BigInt(n) & mask;
    }
    case "A_UINT32":
      return BigInt(toNumber(value)) & mask;
    case "A_FLOAT32": {
      const buf = new ArrayBuffer(4);
      new DataView(buf).setFloat32(0, toNumber(value));
      return BigInt(new DataView(buf).getUint32(0));
    }
    case "A_FLOAT64": {
      const buf = new ArrayBuffer(8);
      new DataView(buf).setFloat64(0, toNumber(value));
      return new DataView(buf).getBigUint64(0);
    }
    case "A_BYTEFIELD": {
      if (value instanceof Uint8Array) {
        let r = 0n;
        for (const b of value) r = (r << 8n) | BigInt(b);
        return r;
      }
      if (typeof value === "string") {
        const hex = value.replace(/[^0-9a-fA-F]/g, "");
        return hex.length > 0 ? BigInt("0x" + hex) : 0n;
      }
      return 0n;
    }
    case "A_ASCIISTRING":
    case "A_UTF8STRING": {
      const bytes = new TextEncoder().encode(String(value ?? ""));
      let r = 0n;
      for (const b of bytes) r = (r << 8n) | BigInt(b);
      return r;
    }
    case "A_UNICODE2STRING": {
      const s = String(value ?? "");
      let r = 0n;
      for (let i = 0; i < s.length; i++)
        r = (r << 16n) | BigInt(s.charCodeAt(i));
      return r;
    }
    default:
      return BigInt(toNumber(value)) & mask;
  }
}

function bigIntToValue(
  raw: bigint,
  baseDataType: BaseDataType,
  bitLength: number,
): unknown {
  switch (baseDataType) {
    case "A_INT32": {
      if (bitLength > 0 && (raw >> BigInt(bitLength - 1)) & 1n)
        return Number(raw - (1n << BigInt(bitLength)));
      return Number(raw);
    }
    case "A_UINT32":
      return Number(raw);
    case "A_FLOAT32": {
      const buf = new ArrayBuffer(4);
      new DataView(buf).setUint32(0, Number(raw & 0xffffffffn));
      return new DataView(buf).getFloat32(0);
    }
    case "A_FLOAT64": {
      const buf = new ArrayBuffer(8);
      new DataView(buf).setBigUint64(0, raw & 0xffffffffffffffffn);
      return new DataView(buf).getFloat64(0);
    }
    case "A_BYTEFIELD": {
      const byteLen = Math.ceil(bitLength / 8);
      const bytes = new Uint8Array(byteLen);
      let v = raw;
      for (let i = byteLen - 1; i >= 0; i--) {
        bytes[i] = Number(v & 0xffn);
        v >>= 8n;
      }
      return bytes;
    }
    case "A_ASCIISTRING":
    case "A_UTF8STRING": {
      const byteLen = Math.ceil(bitLength / 8);
      const bytes = new Uint8Array(byteLen);
      let v = raw;
      for (let i = byteLen - 1; i >= 0; i--) {
        bytes[i] = Number(v & 0xffn);
        v >>= 8n;
      }
      return new TextDecoder("utf-8").decode(bytes);
    }
    case "A_UNICODE2STRING": {
      const charCount = Math.ceil(bitLength / 16);
      const codes: number[] = [];
      let v = raw;
      for (let i = 0; i < charCount; i++) {
        codes.unshift(Number(v & 0xffffn));
        v >>= 16n;
      }
      return String.fromCharCode(...codes);
    }
    default:
      return Number(raw);
  }
}

// ---- Atomic emplace / extract ----

export function emplaceAtomicValue(
  value: unknown,
  bitLength: number,
  baseDataType: BaseDataType,
  isHighLow: boolean,
  state: EncodeState,
): void {
  if (bitLength === 0) return;

  const bitPos = cursorBit(state);
  const bytePos = cursorByte(state);
  const byteLength = Math.ceil((bitLength + bitPos) / 8);

  state.codedMessage = ensureCapacity(state.codedMessage, bytePos + byteLength);

  let valueBigInt = valueToBigInt(value, baseDataType, bitLength);

  if (!isHighLow && isNumericType(baseDataType)) {
    valueBigInt = byteSwap(valueBigInt, Math.ceil(bitLength / 8));
  }

  writeBits(state.codedMessage, state.cursorBitPosition, bitLength, valueBigInt);

  state.cursorBitPosition = (bytePos + byteLength) * 8;
}

export function extractAtomicValue(
  bitLength: number,
  baseDataType: BaseDataType,
  isHighLow: boolean,
  state: DecodeState,
): unknown {
  if (bitLength === 0) {
    switch (baseDataType) {
      case "A_INT32":
      case "A_UINT32":
        return 0;
      case "A_FLOAT32":
      case "A_FLOAT64":
        return 0.0;
      case "A_BYTEFIELD":
        return new Uint8Array(0);
      default:
        return "";
    }
  }

  const bitPos = cursorBit(state);
  const bytePos = cursorByte(state);
  const byteLength = Math.ceil((bitLength + bitPos) / 8);

  if (bytePos + byteLength > state.codedMessage.length) {
    throw new DecodeError(
      `Not enough data: need ${bytePos + byteLength} bytes, have ${state.codedMessage.length}`,
    );
  }

  let raw = readBits(state.codedMessage, state.cursorBitPosition, bitLength);

  if (!isHighLow && isNumericType(baseDataType)) {
    raw = byteSwap(raw, Math.ceil(bitLength / 8));
  }

  state.cursorBitPosition = (bytePos + byteLength) * 8;

  return bigIntToValue(raw, baseDataType, bitLength);
}

// ---- DiagCodedType encode / decode ----

export function encodeDct(
  dct: DiagCodedType,
  internalValue: unknown,
  state: EncodeState,
): void {
  const baseDataType = dct.baseDataType ?? "A_UINT32";
  switch (dct.dctType) {
    case "STANDARD-LENGTH-TYPE": {
      const slt = dct as StandardLengthType;
      const bitLength = slt.bitLength ?? 0;
      emplaceAtomicValue(
        internalValue,
        bitLength,
        baseDataType,
        slt.isHighlowByteOrder,
        state,
      );
      break;
    }
    case "LEADING-LENGTH-INFO-TYPE": {
      const llit = dct as LeadingLengthInfoType;
      const headerBitLen = llit.bitLength ?? 8;
      const byteLen = minimalByteLength(internalValue, baseDataType);
      emplaceAtomicValue(byteLen, headerBitLen, "A_UINT32", dct.isHighlowByteOrder, state);
      emplaceAtomicValue(
        internalValue,
        byteLen * 8,
        baseDataType,
        dct.isHighlowByteOrder,
        state,
      );
      break;
    }
    case "MIN-MAX-LENGTH-TYPE": {
      const mml = dct as MinMaxLengthType;
      const bytes = valueToBytes(internalValue, baseDataType);
      const byteLen = Math.max(bytes.length, mml.minLength);
      const maxLen = mml.maxLength;
      const padded = new Uint8Array(byteLen);
      padded.set(bytes.slice(0, byteLen));
      emplaceAtomicValue(
        padded,
        byteLen * 8,
        "A_BYTEFIELD",
        dct.isHighlowByteOrder,
        state,
      );
      if (
        !state.isEndOfPdu &&
        mml.termination !== "END-OF-PDU" &&
        (maxLen === null || byteLen < maxLen)
      ) {
        const termByte =
          mml.termination === "HEX-FF" ? 0xff : 0x00;
        const termWidth = baseDataType === "A_UNICODE2STRING" ? 2 : 1;
        for (let i = 0; i < termWidth; i++)
          emplaceAtomicValue(termByte, 8, "A_UINT32", true, state);
      }
      break;
    }
    case "PARAM-LENGTH-INFO-TYPE": {
      const pli = dct as ParamLengthInfoType;
      const keyName = pli.lengthKeyRef ?? "";
      let bitLength = state.lengthKeys.get(keyName);
      if (bitLength === undefined) {
        bitLength = implicitBitLength(internalValue, baseDataType);
        state.lengthKeys.set(keyName, bitLength);
      }
      emplaceAtomicValue(
        internalValue,
        bitLength,
        baseDataType,
        dct.isHighlowByteOrder,
        state,
      );
      break;
    }
    default:
      throw new EncodeError(`Unknown DCT type: ${dct.dctType}`);
  }
}

export function decodeDct(
  dct: DiagCodedType,
  state: DecodeState,
): unknown {
  const baseDataType = dct.baseDataType ?? "A_UINT32";
  switch (dct.dctType) {
    case "STANDARD-LENGTH-TYPE": {
      const slt = dct as StandardLengthType;
      return extractAtomicValue(
        slt.bitLength ?? 0,
        baseDataType,
        slt.isHighlowByteOrder,
        state,
      );
    }
    case "LEADING-LENGTH-INFO-TYPE": {
      const llit = dct as LeadingLengthInfoType;
      const headerBitLen = llit.bitLength ?? 8;
      const byteLen = extractAtomicValue(
        headerBitLen,
        "A_UINT32",
        dct.isHighlowByteOrder,
        state,
      ) as number;
      return extractAtomicValue(
        byteLen * 8,
        baseDataType,
        dct.isHighlowByteOrder,
        state,
      );
    }
    case "MIN-MAX-LENGTH-TYPE": {
      const mml = dct as MinMaxLengthType;
      const startByte = cursorByte(state);
      const termWidth = baseDataType === "A_UNICODE2STRING" ? 2 : 1;
      const endByte = state.codedMessage.length;
      const maxEnd = mml.maxLength !== null
        ? Math.min(startByte + mml.maxLength, endByte)
        : endByte;
      let valueEnd = maxEnd;
      if (mml.termination !== "END-OF-PDU") {
        const termByte = mml.termination === "HEX-FF" ? 0xff : 0x00;
        for (
          let pos = startByte + mml.minLength;
          pos + termWidth <= maxEnd;
          pos += termWidth
        ) {
          let found = true;
          for (let j = 0; j < termWidth; j++) {
            if (state.codedMessage[pos + j] !== termByte) {
              found = false;
              break;
            }
          }
          if (found) {
            valueEnd = pos;
            break;
          }
        }
      }
      const valueBitLen = (valueEnd - startByte) * 8;
      const result = extractAtomicValue(
        valueBitLen,
        baseDataType,
        dct.isHighlowByteOrder,
        state,
      );
      if (valueEnd < maxEnd && mml.termination !== "END-OF-PDU") {
        state.cursorBitPosition += termWidth * 8;
      }
      return result;
    }
    case "PARAM-LENGTH-INFO-TYPE": {
      const pli = dct as ParamLengthInfoType;
      const keyName = pli.lengthKeyRef ?? "";
      const bitLength = state.lengthKeys.get(keyName);
      if (bitLength === undefined)
        throw new DecodeError(
          `Length key "${keyName}" not found — was it decoded before this parameter?`,
        );
      return extractAtomicValue(
        bitLength,
        baseDataType,
        dct.isHighlowByteOrder,
        state,
      );
    }
    default:
      throw new DecodeError(`Unknown DCT type: ${dct.dctType}`);
  }
}

function minimalByteLength(value: unknown, baseDataType: BaseDataType): number {
  if (value instanceof Uint8Array) return value.length;
  if (isStringType(baseDataType)) {
    const s = String(value ?? "");
    if (baseDataType === "A_UNICODE2STRING") return s.length * 2;
    return new TextEncoder().encode(s).length;
  }
  if (baseDataType === "A_FLOAT64") return 8;
  if (baseDataType === "A_FLOAT32") return 4;
  const n = Math.abs(toNumber(value));
  if (n === 0) return 1;
  return Math.ceil(Math.ceil(Math.log2(n + 1)) / 8) || 1;
}

function implicitBitLength(
  value: unknown,
  baseDataType: BaseDataType,
): number {
  return minimalByteLength(value, baseDataType) * 8;
}

function valueToBytes(value: unknown, baseDataType: BaseDataType): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (isStringType(baseDataType)) {
    if (baseDataType === "A_UNICODE2STRING") {
      const s = String(value ?? "");
      const bytes = new Uint8Array(s.length * 2);
      for (let i = 0; i < s.length; i++) {
        const code = s.charCodeAt(i);
        bytes[i * 2] = (code >> 8) & 0xff;
        bytes[i * 2 + 1] = code & 0xff;
      }
      return bytes;
    }
    return new TextEncoder().encode(String(value ?? ""));
  }
  return new Uint8Array(0);
}

// ---- DOP encode / decode ----

export function encodeDop(
  dop: DataObjectProperty,
  physicalValue: unknown,
  state: EncodeState,
): void {
  if (!dop.diagCodedType)
    throw new EncodeError(`DOP "${dop.shortName}" has no DiagCodedType`);
  const internalValue = dop.compuMethod
    ? physToInternal(physicalValue, dop.compuMethod)
    : physicalValue;
  encodeDct(dop.diagCodedType, internalValue, state);
}

export function decodeDop(
  dop: DataObjectProperty,
  state: DecodeState,
): unknown {
  if (!dop.diagCodedType)
    throw new DecodeError(`DOP "${dop.shortName}" has no DiagCodedType`);
  const internalValue = decodeDct(dop.diagCodedType, state);
  if (dop.compuMethod) return internalToPhys(internalValue, dop.compuMethod);
  return internalValue;
}

// ---- DopBase encode / decode (dispatch on dopType) ----

function encodeDopBase(
  dop: DopBase,
  physicalValue: unknown,
  state: EncodeState,
): void {
  switch (dop.dopType) {
    case "DOP":
      encodeDop(dop as DataObjectProperty, physicalValue, state);
      break;
    case "STRUCTURE":
      encodeComposite(
        (dop as Structure).parameters,
        toValueMap(physicalValue),
        state,
      );
      break;
    case "DTC-DOP": {
      const dtcDop = dop as DtcDop;
      if (dtcDop.diagCodedType)
        encodeDct(dtcDop.diagCodedType, physicalValue, state);
      break;
    }
    default:
      throw new EncodeError(
        `Unsupported DOP type for encoding: ${dop.dopType}`,
      );
  }
}

function decodeDopBase(
  dop: DopBase,
  state: DecodeState,
): unknown {
  switch (dop.dopType) {
    case "DOP":
      return decodeDop(dop as DataObjectProperty, state);
    case "STRUCTURE":
      return decodeComposite(
        (dop as Structure).parameters,
        state,
      );
    case "DTC-DOP": {
      const dtcDop = dop as DtcDop;
      if (!dtcDop.diagCodedType)
        throw new DecodeError("DTC-DOP has no DiagCodedType");
      const internal = decodeDct(dtcDop.diagCodedType, state);
      if (dtcDop.compuMethod)
        return internalToPhys(internal, dtcDop.compuMethod);
      return internal;
    }
    default:
      throw new DecodeError(
        `Unsupported DOP type for decoding: ${dop.dopType}`,
      );
  }
}

function toValueMap(value: unknown): Map<string, unknown> {
  if (value instanceof Map) return value as Map<string, unknown>;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return new Map(Object.entries(value as Record<string, unknown>));
  }
  return new Map();
}

// ---- Parameter encode / decode ----

function positionCursor(
  param: Parameter,
  state: { cursorBitPosition: number; originBitPosition: number },
): void {
  if (param.bytePosition != null) {
    const originByte = Math.floor(state.originBitPosition / 8);
    state.cursorBitPosition = (originByte + param.bytePosition) * 8;
  }
  const bitPos = param.bitPosition ?? 0;
  state.cursorBitPosition =
    Math.floor(state.cursorBitPosition / 8) * 8 + bitPos;
}

function resetBitPosition(
  state: { cursorBitPosition: number },
): void {
  state.cursorBitPosition = Math.floor(state.cursorBitPosition / 8) * 8;
}

export function encodeParameter(
  param: Parameter,
  value: unknown,
  state: EncodeState,
): void {
  positionCursor(param, state);

  switch (param.parameterType) {
    case "CODED-CONST": {
      const cc = param as CodedConstParameter;
      if (!cc.diagCodedType)
        throw new EncodeError(
          `CODED-CONST "${param.shortName}" has no DiagCodedType`,
        );
      encodeDct(cc.diagCodedType, cc.codedValue, state);
      break;
    }
    case "VALUE": {
      const vp = param as ValueParameter;
      const physValue =
        value !== undefined && value !== null
          ? value
          : vp.physicalDefaultValue;
      if (!vp.dop)
        throw new EncodeError(
          `VALUE "${param.shortName}" has no DOP`,
        );
      encodeDopBase(vp.dop, physValue, state);
      break;
    }
    case "PHYS-CONST": {
      const pc = param as PhysicalConstantParameter;
      if (!pc.dop)
        throw new EncodeError(
          `PHYS-CONST "${param.shortName}" has no DOP`,
        );
      encodeDopBase(pc.dop, pc.physicalConstantValue, state);
      break;
    }
    case "NRC-CONST": {
      const nrc = param as NrcConstParameter;
      if (!nrc.diagCodedType)
        throw new EncodeError(
          `NRC-CONST "${param.shortName}" has no DiagCodedType`,
        );
      const bitLen = nrc.diagCodedType.bitLength ?? 8;
      state.cursorBitPosition += bitLen;
      resetBitPosition(state);
      return;
    }
    case "MATCHING-REQUEST-PARAM": {
      const mrp = param as MatchingRequestParameter;
      if (
        state.triggeringRequest &&
        mrp.requestBytePos != null &&
        mrp.byteLength != null
      ) {
        const src = state.triggeringRequest.slice(
          mrp.requestBytePos,
          mrp.requestBytePos + mrp.byteLength,
        );
        const bytePos = cursorByte(state);
        state.codedMessage = ensureCapacity(
          state.codedMessage,
          bytePos + src.length,
        );
        state.codedMessage.set(src, bytePos);
        state.cursorBitPosition += mrp.byteLength * 8;
      }
      break;
    }
    case "LENGTH-KEY": {
      const lk = param as LengthKeyParameter;
      if (!lk.dop)
        throw new EncodeError(
          `LENGTH-KEY "${param.shortName}" has no DOP`,
        );
      if (value !== undefined && value !== null) {
        state.lengthKeys.set(param.shortName, toNumber(value));
      }
      encodeDopBase(lk.dop, value ?? 0, state);
      break;
    }
    case "RESERVED": {
      const bitLen = param.staticBitLength() ?? 8;
      const byteLen = Math.ceil(bitLen / 8);
      state.codedMessage = ensureCapacity(
        state.codedMessage,
        cursorByte(state) + byteLen,
      );
      state.cursorBitPosition += bitLen;
      break;
    }
    case "TABLE-KEY":
    case "TABLE-STRUCT":
    case "SYSTEM":
    case "DYNAMIC":
    case "TABLE-ENTRY":
      break;
    default: {
      const pwdop = param as ParameterWithDop;
      if (pwdop.dop) {
        encodeDopBase(pwdop.dop, value, state);
      }
      break;
    }
  }

  resetBitPosition(state);
}

export function decodeParameter(
  param: Parameter,
  state: DecodeState,
): unknown {
  positionCursor(param, state);

  let result: unknown;

  switch (param.parameterType) {
    case "CODED-CONST": {
      const cc = param as CodedConstParameter;
      if (!cc.diagCodedType)
        throw new DecodeError(
          `CODED-CONST "${param.shortName}" has no DiagCodedType`,
        );
      result = decodeDct(cc.diagCodedType, state);
      break;
    }
    case "VALUE": {
      const vp = param as ValueParameter;
      if (!vp.dop)
        throw new DecodeError(
          `VALUE "${param.shortName}" has no DOP`,
        );
      result = decodeDopBase(vp.dop, state);
      break;
    }
    case "PHYS-CONST": {
      const pc = param as PhysicalConstantParameter;
      if (!pc.dop)
        throw new DecodeError(
          `PHYS-CONST "${param.shortName}" has no DOP`,
        );
      result = decodeDopBase(pc.dop, state);
      break;
    }
    case "NRC-CONST": {
      const nrc = param as NrcConstParameter;
      if (!nrc.diagCodedType)
        throw new DecodeError(
          `NRC-CONST "${param.shortName}" has no DiagCodedType`,
        );
      result = decodeDct(nrc.diagCodedType, state);
      break;
    }
    case "MATCHING-REQUEST-PARAM": {
      const mrp = param as MatchingRequestParameter;
      const byteLen = mrp.byteLength ?? 1;
      result = extractAtomicValue(
        byteLen * 8,
        "A_UINT32",
        false,
        state,
      );
      break;
    }
    case "LENGTH-KEY": {
      const lk = param as LengthKeyParameter;
      if (!lk.dop)
        throw new DecodeError(
          `LENGTH-KEY "${param.shortName}" has no DOP`,
        );
      result = decodeDopBase(lk.dop, state);
      (state.lengthKeys as Map<string, number>).set(
        param.shortName,
        toNumber(result),
      );
      break;
    }
    case "RESERVED": {
      const bitLen = param.staticBitLength() ?? 8;
      result = extractAtomicValue(
        bitLen,
        "A_UINT32",
        false,
        state,
      );
      break;
    }
    default: {
      const pwdop = param as ParameterWithDop;
      if (pwdop.dop) {
        result = decodeDopBase(pwdop.dop, state);
      } else {
        result = null;
      }
      break;
    }
  }

  resetBitPosition(state);
  return result;
}

// ---- Composite encode / decode (parameter list iteration) ----

export function encodeComposite(
  params: Iterable<Parameter>,
  values: Map<string, unknown>,
  state: EncodeState,
): void {
  const paramList = [...params];
  const savedOrigin = state.originBitPosition;
  state.originBitPosition = state.cursorBitPosition;
  const savedEndOfPdu = state.isEndOfPdu;
  state.isEndOfPdu = false;

  for (let i = 0; i < paramList.length; i++) {
    const param = paramList[i];
    if (i === paramList.length - 1) state.isEndOfPdu = savedEndOfPdu;
    const value = values.get(param.shortName);
    encodeParameter(param, value, state);
  }

  state.originBitPosition = savedOrigin;
}

export function decodeComposite(
  params: Iterable<Parameter>,
  state: DecodeState,
): Map<string, unknown> {
  const result = new Map<string, unknown>();
  const savedOrigin = state.originBitPosition;
  (state as { originBitPosition: number }).originBitPosition =
    state.cursorBitPosition;

  for (const param of params) {
    try {
      const value = decodeParameter(param, state);
      result.set(param.shortName, value);
    } catch (e) {
      if (e instanceof DecodeError) throw e;
      break;
    }
  }

  (state as { originBitPosition: number }).originBitPosition = savedOrigin;
  return result;
}

// ---- Coded const prefix for service matching ----

export function codedConstPrefix(
  params: Iterable<Parameter>,
): Uint8Array {
  const state = createEncodeState(16);
  for (const param of params) {
    if (
      param.parameterType === "CODED-CONST" ||
      param.parameterType === "PHYS-CONST"
    ) {
      try {
        encodeParameter(param, undefined, state);
      } catch {
        break;
      }
    } else {
      break;
    }
  }
  return state.codedMessage.slice(0, cursorByte(state));
}

export function prefixMatches(
  pdu: Uint8Array,
  prefix: Uint8Array,
): boolean {
  if (prefix.length === 0) return false;
  if (pdu.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (pdu[i] !== prefix[i]) return false;
  }
  return true;
}
