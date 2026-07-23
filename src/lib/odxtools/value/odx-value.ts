/**
 * The public value type for encode/decode — mirrors Java's OdxValue sealed hierarchy.
 *
 * Discriminated union: switch on `type` to narrow.
 */
export type OdxValue =
  | OdxIntValue
  | OdxFloatValue
  | OdxTextValue
  | OdxBytesValue
  | OdxStructValue
  | OdxListValue
  | OdxNullValue;

export interface OdxIntValue {
  readonly type: "int";
  readonly value: number | bigint;
}

export interface OdxFloatValue {
  readonly type: "float";
  readonly value: number;
}

export interface OdxTextValue {
  readonly type: "text";
  readonly value: string;
}

export interface OdxBytesValue {
  readonly type: "bytes";
  readonly value: Uint8Array;
}

export interface OdxStructValue {
  readonly type: "struct";
  readonly fields: ReadonlyMap<string, OdxValue>;
}

export interface OdxListValue {
  readonly type: "list";
  readonly items: readonly OdxValue[];
}

export interface OdxNullValue {
  readonly type: "null";
}

// ---- Factory helpers ----

export const OdxValues = {
  int(value: number | bigint): OdxIntValue {
    return { type: "int", value };
  },
  float(value: number): OdxFloatValue {
    return { type: "float", value };
  },
  text(value: string): OdxTextValue {
    return { type: "text", value };
  },
  bytes(value: Uint8Array): OdxBytesValue {
    return { type: "bytes", value };
  },
  struct(fields: ReadonlyMap<string, OdxValue>): OdxStructValue {
    return { type: "struct", fields };
  },
  list(items: readonly OdxValue[]): OdxListValue {
    return { type: "list", items };
  },
  NULL: { type: "null" } as OdxNullValue,
} as const;
