/**
 * Parsing of pack sizes as written by Dutch retailers ("500 g", "Per 1200 ml",
 * "6 x 33 cl", "1,5 liter", "ca. 160 g", "20 stuks") into a base quantity.
 *
 * Base units: grams (g), millilitres (ml) or pieces (piece).
 * Returns null when the size cannot be parsed with confidence — callers must
 * then treat the unit price as unknown rather than guess.
 */
export type BaseUnit = 'g' | 'ml' | 'piece';

export interface ParsedSize {
  value: number; // total amount in base unit
  unit: BaseUnit;
  approximate: boolean; // "ca." / weighted products
}

const UNIT_MAP: Record<string, { unit: BaseUnit; factor: number }> = {
  g: { unit: 'g', factor: 1 },
  gr: { unit: 'g', factor: 1 },
  grm: { unit: 'g', factor: 1 },
  gram: { unit: 'g', factor: 1 },
  grams: { unit: 'g', factor: 1 },
  kg: { unit: 'g', factor: 1000 },
  kilo: { unit: 'g', factor: 1000 },
  kilogram: { unit: 'g', factor: 1000 },
  ml: { unit: 'ml', factor: 1 },
  milliliter: { unit: 'ml', factor: 1 },
  mililiter: { unit: 'ml', factor: 1 },
  mililiters: { unit: 'ml', factor: 1 },
  milliliters: { unit: 'ml', factor: 1 },
  cl: { unit: 'ml', factor: 10 },
  centiliter: { unit: 'ml', factor: 10 },
  dl: { unit: 'ml', factor: 100 },
  l: { unit: 'ml', factor: 1000 },
  liter: { unit: 'ml', factor: 1000 },
  litre: { unit: 'ml', factor: 1000 },
  st: { unit: 'piece', factor: 1 },
  stk: { unit: 'piece', factor: 1 },
  stuk: { unit: 'piece', factor: 1 },
  stuks: { unit: 'piece', factor: 1 },
  pieces: { unit: 'piece', factor: 1 },
};

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const UNIT = String.raw`([a-zA-Z]+)`;

function num(s: string): number {
  return parseFloat(s.replace(',', '.'));
}

export function parseSize(raw: string | null | undefined): ParsedSize | null {
  if (!raw) return null;
  let s = raw.toLowerCase().replace(/•.*$/, '').trim();
  const approximate = /\bca\.?\s*/.test(s);
  s = s.replace(/\bca\.?\s*/g, '').replace(/^per\s+/, '').trim();
  if (s === 'stuk' || s === 'per stuk') return { value: 1, unit: 'piece', approximate };

  // "6 x 33 cl" / "2x500g"
  let m = s.match(new RegExp(String.raw`^${NUM}\s*x\s*${NUM}\s*${UNIT}\b`));
  if (m) {
    const u = UNIT_MAP[m[3]];
    if (!u) return null;
    return { value: round(num(m[1]) * num(m[2]) * u.factor), unit: u.unit, approximate };
  }
  // "500 g", "1,5 liter", "500GR"
  m = s.match(new RegExp(String.raw`^${NUM}\s*${UNIT}\b`));
  if (m) {
    const u = UNIT_MAP[m[2]];
    if (!u) return null;
    const value = round(num(m[1]) * u.factor);
    if (!(value > 0)) return null;
    return { value, unit: u.unit, approximate };
  }
  return null;
}

/** Try the explicit size field first, then a size embedded at the end of the product name. */
export function parseSizeFromNameOrField(size: string | null | undefined, name: string): ParsedSize | null {
  const fromField = parseSize(size);
  if (fromField) return fromField;
  const m = name.toLowerCase().match(new RegExp(String.raw`(?:ca\.?\s*)?(\d+\s*x\s*)?${NUM}\s*(g|gr|gram|kg|ml|cl|l|liter|st|stuks)\s*$`));
  if (m) return parseSize(m[0]);
  return null;
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}

/**
 * Unit price in cents per kg / l / piece. Returns null when size unknown.
 */
export function unitPrice(priceCents: number, size: ParsedSize | null): { cents: number; basis: 'kg' | 'l' | 'piece' } | null {
  if (!size || size.value <= 0) return null;
  if (size.unit === 'g') return { cents: Math.round((priceCents / size.value) * 1000), basis: 'kg' };
  if (size.unit === 'ml') return { cents: Math.round((priceCents / size.value) * 1000), basis: 'l' };
  return { cents: Math.round(priceCents / size.value), basis: 'piece' };
}
