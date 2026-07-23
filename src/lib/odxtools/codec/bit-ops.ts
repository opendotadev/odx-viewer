/**
 * Bit-level read/write operations on Uint8Array buffers.
 * Mirrors Java's BitCursor (read) and BitPacker (write).
 *
 * All positions are in bits. Uses DataView + BigInt for values > 32 bits.
 */

/** Read `bitLength` bits starting at `bitPosition` from `buffer`, returned as bigint. */
export function readBits(
  buffer: Uint8Array,
  bitPosition: number,
  bitLength: number,
): bigint {
  if (bitLength === 0) return 0n;

  let result = 0n;
  for (let i = 0; i < bitLength; i++) {
    const byteIdx = Math.floor((bitPosition + i) / 8);
    const bitIdx = 7 - ((bitPosition + i) % 8); // MSB-first within each byte
    if (byteIdx < buffer.length && (buffer[byteIdx] & (1 << bitIdx)) !== 0) {
      result |= 1n << BigInt(bitLength - 1 - i);
    }
  }
  return result;
}

/** Write `bitLength` bits of `value` starting at `bitPosition` into `buffer`. */
export function writeBits(
  buffer: Uint8Array,
  bitPosition: number,
  bitLength: number,
  value: bigint,
): void {
  for (let i = 0; i < bitLength; i++) {
    const byteIdx = Math.floor((bitPosition + i) / 8);
    const bitIdx = 7 - ((bitPosition + i) % 8);
    if (byteIdx >= buffer.length) break;
    if ((value >> BigInt(bitLength - 1 - i)) & 1n) {
      buffer[byteIdx] |= 1 << bitIdx;
    } else {
      buffer[byteIdx] &= ~(1 << bitIdx);
    }
  }
}

/** Grow `buffer` so it has at least `minBytes` capacity. Returns the (possibly new) buffer. */
export function ensureCapacity(
  buffer: Uint8Array,
  minBytes: number,
): Uint8Array {
  if (buffer.length >= minBytes) return buffer;
  const grown = new Uint8Array(Math.max(minBytes, buffer.length * 2));
  grown.set(buffer);
  return grown;
}
