/**
 * Core codec types — the encode/decode contract and bit-level state.
 * Mirrors Python's codec layer + Java's Codec interface.
 */

import type { OdxValue } from "../value/odx-value";

/** The base data types ODX defines for coded and physical values. */
export type BaseDataType =
  | "A_INT32"
  | "A_UINT32"
  | "A_FLOAT32"
  | "A_FLOAT64"
  | "A_ASCIISTRING"
  | "A_UTF8STRING"
  | "A_UNICODE2STRING"
  | "A_BYTEFIELD";

/** Display radix hint for the physical representation. */
export type Radix = "DEC" | "HEX" | "OCT" | "BIN";

/** The diag-coded-type category (how bytes are laid out on the wire). */
export type DctType =
  | "STANDARD-LENGTH-TYPE"
  | "MIN-MAX-LENGTH-TYPE"
  | "LEADING-LENGTH-INFO-TYPE"
  | "PARAM-LENGTH-INFO-TYPE";

/** Physical type descriptor (the display-side type). */
export interface PhysicalType {
  readonly baseDataType: BaseDataType;
  readonly displayRadix: Radix | null;
  readonly precision: number | null;
}

/** Encode state threaded through the codec tree. */
export interface EncodeState {
  codedMessage: Uint8Array;
  cursorBitPosition: number;
  originBitPosition: number;
  lengthKeys: Map<string, number>;
  isEndOfPdu: boolean;
  triggeringRequest: Uint8Array | null;
}

/** Decode state threaded through the codec tree. */
export interface DecodeState {
  readonly codedMessage: Uint8Array;
  cursorBitPosition: number;
  readonly originBitPosition: number;
  lengthKeys: Map<string, number>;
}

/**
 * The codec contract — implemented by parameters and by complex coding objects.
 * Mirrors Java's Codec interface.
 */
export interface Codec {
  encodeIntoPdu(physicalValue: OdxValue | undefined, state: EncodeState): void;
  decodeFromPdu(state: DecodeState): OdxValue;
  staticBitLength(): number | null;
}
