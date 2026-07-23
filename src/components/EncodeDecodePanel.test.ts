import { describe, expect, it } from "vitest";
import { analyzeHex } from "./EncodeDecodePanel";

// analyzeHex mirrors how the backend normalizes pasted hex (drop `0x` and any non-hex chars), so the
// UI can preview exactly what will be decoded. These cases lock that normalization in place.
describe("analyzeHex", () => {
  it("groups clean hex into spaced, upper-cased byte pairs", () => {
    const r = analyzeHex("ba1203");
    expect(r.spaced).toBe("BA 12 03");
    expect(r.bytes).toBe(3);
    expect(r.empty).toBe(false);
    expect(r.oddLength).toBe(false);
    expect(r.stray).toBe(false);
  });

  it("preserves already-spaced input and is case-insensitive", () => {
    const r = analyzeHex("BA 12 03");
    expect(r.spaced).toBe("BA 12 03");
    expect(r.bytes).toBe(3);
    expect(r.stray).toBe(false);
  });

  it("drops 0x / 0X prefixes without flagging stray characters", () => {
    const r = analyzeHex("0xBA 0x12 0X03");
    expect(r.spaced).toBe("BA 12 03");
    expect(r.bytes).toBe(3);
    // The x in 0x is removed by the prefix strip, so it must not count as a stray character.
    expect(r.stray).toBe(false);
  });

  it("ignores genuine non-hex characters but flags them as stray", () => {
    const r = analyzeHex("BA-12:03!");
    expect(r.spaced).toBe("BA 12 03");
    expect(r.bytes).toBe(3);
    expect(r.stray).toBe(true);
    expect(r.oddLength).toBe(false);
  });

  it("flags an odd number of hex digits and floors the byte count", () => {
    const r = analyzeHex("BA123");
    expect(r.oddLength).toBe(true);
    expect(r.bytes).toBe(2);
    expect(r.empty).toBe(false);
  });

  it("reports empty for whitespace-only or no-hex input", () => {
    expect(analyzeHex("").empty).toBe(true);
    expect(analyzeHex("   ").empty).toBe(true);
    const stray = analyzeHex("xyz!!");
    expect(stray.empty).toBe(true);
    expect(stray.bytes).toBe(0);
    expect(stray.spaced).toBe("");
  });
});
