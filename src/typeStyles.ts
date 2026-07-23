export interface TypeStyle {
  dot: string;
  typeBg: string;
  typeColor: string;
  iconBg: string;
  iconColor: string;
  glyph: string;
}

const STYLES: Record<string, TypeStyle> = {
  ROOT:              { dot: "oklch(55% 0.02 260)", typeBg: "oklch(93% 0.006 95)", typeColor: "oklch(40% 0.02 260)", iconBg: "oklch(93% 0.006 95)", iconColor: "oklch(40% 0.02 260)", glyph: "▤" },
  DATABASE:          { dot: "oklch(55% 0.02 260)", typeBg: "oklch(93% 0.006 95)", typeColor: "oklch(40% 0.02 260)", iconBg: "oklch(93% 0.006 95)", iconColor: "oklch(40% 0.02 260)", glyph: "▤" },
  GROUP:             { dot: "oklch(70% 0.006 95)", typeBg: "oklch(93% 0.006 95)", typeColor: "oklch(45% 0.02 260)", iconBg: "oklch(93% 0.006 95)", iconColor: "oklch(45% 0.02 260)", glyph: "▦" },
  PROTOCOL:          { dot: "oklch(60% 0.15 300)", typeBg: "oklch(93% 0.04 300)", typeColor: "oklch(40% 0.15 300)", iconBg: "oklch(93% 0.04 300)", iconColor: "oklch(40% 0.15 300)", glyph: "P" },
  BASE_VARIANT:      { dot: "oklch(60% 0.13 150)", typeBg: "oklch(93% 0.05 150)", typeColor: "oklch(38% 0.12 150)", iconBg: "oklch(93% 0.05 150)", iconColor: "oklch(38% 0.12 150)", glyph: "L" },
  ECU_VARIANT:       { dot: "oklch(60% 0.13 150)", typeBg: "oklch(93% 0.05 150)", typeColor: "oklch(38% 0.12 150)", iconBg: "oklch(93% 0.05 150)", iconColor: "oklch(38% 0.12 150)", glyph: "L" },
  FUNCTIONAL_GROUP:  { dot: "oklch(60% 0.13 150)", typeBg: "oklch(93% 0.05 150)", typeColor: "oklch(38% 0.12 150)", iconBg: "oklch(93% 0.05 150)", iconColor: "oklch(38% 0.12 150)", glyph: "L" },
  ECU_SHARED_DATA:   { dot: "oklch(60% 0.13 150)", typeBg: "oklch(93% 0.05 150)", typeColor: "oklch(38% 0.12 150)", iconBg: "oklch(93% 0.05 150)", iconColor: "oklch(38% 0.12 150)", glyph: "L" },
  SERVICE:           { dot: "oklch(55% 0.16 265)", typeBg: "oklch(94% 0.03 265)", typeColor: "oklch(40% 0.14 265)", iconBg: "oklch(94% 0.03 265)", iconColor: "oklch(40% 0.14 265)", glyph: "S" },
  DOP:               { dot: "oklch(62% 0.11 195)", typeBg: "oklch(93% 0.04 195)", typeColor: "oklch(38% 0.1 195)", iconBg: "oklch(93% 0.04 195)", iconColor: "oklch(38% 0.1 195)", glyph: "D" },
  "DTC-DOP":         { dot: "oklch(60% 0.18 30)",  typeBg: "oklch(93% 0.05 30)",  typeColor: "oklch(42% 0.16 30)",  iconBg: "oklch(93% 0.05 30)",  iconColor: "oklch(42% 0.16 30)",  glyph: "!" },
  DTC:               { dot: "oklch(60% 0.18 30)",  typeBg: "oklch(93% 0.05 30)",  typeColor: "oklch(42% 0.16 30)",  iconBg: "oklch(93% 0.05 30)",  iconColor: "oklch(42% 0.16 30)",  glyph: "!" },
  PARAM:             { dot: "oklch(55% 0.16 265)", typeBg: "oklch(94% 0.03 265)", typeColor: "oklch(40% 0.14 265)", iconBg: "oklch(94% 0.03 265)", iconColor: "oklch(40% 0.14 265)", glyph: "P" },
  REQUEST:           { dot: "oklch(55% 0.16 265)", typeBg: "oklch(94% 0.03 265)", typeColor: "oklch(40% 0.14 265)", iconBg: "oklch(94% 0.03 265)", iconColor: "oklch(40% 0.14 265)", glyph: "→" },
  RESPONSE:          { dot: "oklch(55% 0.16 265)", typeBg: "oklch(94% 0.03 265)", typeColor: "oklch(40% 0.14 265)", iconBg: "oklch(94% 0.03 265)", iconColor: "oklch(40% 0.14 265)", glyph: "←" },
  POSITIVE:          { dot: "oklch(60% 0.13 150)", typeBg: "oklch(93% 0.05 150)", typeColor: "oklch(38% 0.12 150)", iconBg: "oklch(93% 0.05 150)", iconColor: "oklch(38% 0.12 150)", glyph: "+" },
  NEGATIVE:          { dot: "oklch(60% 0.18 30)",  typeBg: "oklch(93% 0.05 30)",  typeColor: "oklch(42% 0.16 30)",  iconBg: "oklch(93% 0.05 30)",  iconColor: "oklch(42% 0.16 30)",  glyph: "−" },
  GLOBAL_NEGATIVE:   { dot: "oklch(60% 0.18 30)",  typeBg: "oklch(93% 0.05 30)",  typeColor: "oklch(42% 0.16 30)",  iconBg: "oklch(93% 0.05 30)",  iconColor: "oklch(42% 0.16 30)",  glyph: "−" },
  STRUCTURE:         { dot: "oklch(62% 0.11 195)", typeBg: "oklch(93% 0.04 195)", typeColor: "oklch(38% 0.1 195)", iconBg: "oklch(93% 0.04 195)", iconColor: "oklch(38% 0.1 195)", glyph: "{}" },
  FIELD:             { dot: "oklch(62% 0.11 195)", typeBg: "oklch(93% 0.04 195)", typeColor: "oklch(38% 0.1 195)", iconBg: "oklch(93% 0.04 195)", iconColor: "oklch(38% 0.1 195)", glyph: "F" },
  MULTIPLEXER:       { dot: "oklch(60% 0.15 300)", typeBg: "oklch(93% 0.04 300)", typeColor: "oklch(40% 0.15 300)", iconBg: "oklch(93% 0.04 300)", iconColor: "oklch(40% 0.15 300)", glyph: "M" },
  CASE:              { dot: "oklch(60% 0.15 300)", typeBg: "oklch(93% 0.04 300)", typeColor: "oklch(40% 0.15 300)", iconBg: "oklch(93% 0.04 300)", iconColor: "oklch(40% 0.15 300)", glyph: "?" },
  TABLE:             { dot: "oklch(62% 0.11 195)", typeBg: "oklch(93% 0.04 195)", typeColor: "oklch(38% 0.1 195)", iconBg: "oklch(93% 0.04 195)", iconColor: "oklch(38% 0.1 195)", glyph: "T" },
  "TABLE-ROW":       { dot: "oklch(62% 0.11 195)", typeBg: "oklch(93% 0.04 195)", typeColor: "oklch(38% 0.1 195)", iconBg: "oklch(93% 0.04 195)", iconColor: "oklch(38% 0.1 195)", glyph: "R" },
  COMPARAM_SPEC:     { dot: "oklch(60% 0.15 300)", typeBg: "oklch(93% 0.04 300)", typeColor: "oklch(40% 0.15 300)", iconBg: "oklch(93% 0.04 300)", iconColor: "oklch(40% 0.15 300)", glyph: "C" },
  COMPARAM_SUBSET:   { dot: "oklch(60% 0.15 300)", typeBg: "oklch(93% 0.04 300)", typeColor: "oklch(40% 0.15 300)", iconBg: "oklch(93% 0.04 300)", iconColor: "oklch(40% 0.15 300)", glyph: "C" },
  COMPARAM:          { dot: "oklch(60% 0.15 300)", typeBg: "oklch(93% 0.04 300)", typeColor: "oklch(40% 0.15 300)", iconBg: "oklch(93% 0.04 300)", iconColor: "oklch(40% 0.15 300)", glyph: "C" },
  COMPLEX_COMPARAM:  { dot: "oklch(60% 0.15 300)", typeBg: "oklch(93% 0.04 300)", typeColor: "oklch(40% 0.15 300)", iconBg: "oklch(93% 0.04 300)", iconColor: "oklch(40% 0.15 300)", glyph: "C" },
  PROT_STACK:        { dot: "oklch(60% 0.15 300)", typeBg: "oklch(93% 0.04 300)", typeColor: "oklch(40% 0.15 300)", iconBg: "oklch(93% 0.04 300)", iconColor: "oklch(40% 0.15 300)", glyph: "P" },
  ECU_CONFIG:        { dot: "oklch(62% 0.11 195)", typeBg: "oklch(93% 0.04 195)", typeColor: "oklch(38% 0.1 195)", iconBg: "oklch(93% 0.04 195)", iconColor: "oklch(38% 0.1 195)", glyph: "C" },
  CONFIG_DATA:       { dot: "oklch(62% 0.11 195)", typeBg: "oklch(93% 0.04 195)", typeColor: "oklch(38% 0.1 195)", iconBg: "oklch(93% 0.04 195)", iconColor: "oklch(38% 0.1 195)", glyph: "C" },
  VEHICLE_INFO:      { dot: "oklch(60% 0.13 150)", typeBg: "oklch(93% 0.05 150)", typeColor: "oklch(38% 0.12 150)", iconBg: "oklch(93% 0.05 150)", iconColor: "oklch(38% 0.12 150)", glyph: "V" },
  VEHICLE_INFORMATION: { dot: "oklch(60% 0.13 150)", typeBg: "oklch(93% 0.05 150)", typeColor: "oklch(38% 0.12 150)", iconBg: "oklch(93% 0.05 150)", iconColor: "oklch(38% 0.12 150)", glyph: "V" },
  INFO_COMPONENT:    { dot: "oklch(60% 0.13 150)", typeBg: "oklch(93% 0.05 150)", typeColor: "oklch(38% 0.12 150)", iconBg: "oklch(93% 0.05 150)", iconColor: "oklch(38% 0.12 150)", glyph: "I" },
  LOGICAL_LINK:      { dot: "oklch(60% 0.13 150)", typeBg: "oklch(93% 0.05 150)", typeColor: "oklch(38% 0.12 150)", iconBg: "oklch(93% 0.05 150)", iconColor: "oklch(38% 0.12 150)", glyph: "L" },
  FLASH:             { dot: "oklch(60% 0.18 30)",  typeBg: "oklch(93% 0.05 30)",  typeColor: "oklch(42% 0.16 30)",  iconBg: "oklch(93% 0.05 30)",  iconColor: "oklch(42% 0.16 30)",  glyph: "F" },
  ECU_MEM:           { dot: "oklch(60% 0.18 30)",  typeBg: "oklch(93% 0.05 30)",  typeColor: "oklch(42% 0.16 30)",  iconBg: "oklch(93% 0.05 30)",  iconColor: "oklch(42% 0.16 30)",  glyph: "M" },
  ECU_MEM_CONNECTOR: { dot: "oklch(60% 0.18 30)",  typeBg: "oklch(93% 0.05 30)",  typeColor: "oklch(42% 0.16 30)",  iconBg: "oklch(93% 0.05 30)",  iconColor: "oklch(42% 0.16 30)",  glyph: "M" },
};

const DEFAULT_STYLE: TypeStyle = {
  dot: "oklch(55% 0.02 260)",
  typeBg: "oklch(93% 0.006 95)",
  typeColor: "oklch(40% 0.02 260)",
  iconBg: "oklch(93% 0.006 95)",
  iconColor: "oklch(40% 0.02 260)",
  glyph: "·",
};

export function getTypeStyle(type: string): TypeStyle {
  return STYLES[type] ?? DEFAULT_STYLE;
}

export function showDot(type: string): boolean {
  return type !== "ROOT" && type !== "DATABASE" && type !== "GROUP";
}
