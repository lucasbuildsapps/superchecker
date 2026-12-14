/**
 * Text normalization used for search and for cautious cross-retailer matching.
 */

export function stripDiacritics(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Lowercase, no diacritics, punctuation collapsed to single spaces. */
export function normText(s: string): string {
  return stripDiacritics(s)
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9%+]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Remove a trailing pack size such as "520 g" or "ca. 160 g" or "6 x 33 cl" from a product name. */
export function stripTrailingSize(name: string): string {
  return name
    .replace(/[,\s]*(?:ca\.?\s*)?(?:\d+\s*x\s*)?\d+(?:[.,]\d+)?\s*(?:g|gr|gram|kg|ml|cl|l|liter|st|stuks|wasbeurten)\b\.?\s*$/i, '')
    .replace(/-\d{6,}$/, '') // e.g. Lidl "2 dames tops-0483542"
    .trim();
}

/**
 * Own-brand labels per retailer. Products under these labels are never treated
 * as identical across retailers; they are offered as "own-brand equivalents".
 */
export const OWN_BRANDS: Record<string, string[]> = {
  ah: ['ah', 'ah biologisch', 'ah terra', 'ah excellent', 'ah basic', 'ah puur&eerlijk', 'ah puur eerlijk'],
  jumbo: ['jumbo'],
  plus: ['plus'],
  dirk: ['1 de beste', 'dirk'],
  dekamarkt: ['1 de beste', 'deka'],
  hoogvliet: ['hoogvliet', 'gwoon'],
  spar: ['spar', 'gwoon'],
  poiesz: ['poiesz', 'gwoon'],
  vomar: ['vomar', 'gwoon'],
  lidl: [],
  aldi: [],
};

const ALL_OWN_BRAND_PREFIXES = Array.from(new Set(Object.values(OWN_BRANDS).flat())).sort((a, b) => b.length - a.length);

export function ownBrandOf(normName: string): string | null {
  for (const p of ALL_OWN_BRAND_PREFIXES) {
    if (normName === p || normName.startsWith(p + ' ')) return p;
  }
  return null;
}

/**
 * Key for "very likely the same branded product": normalized name (size removed) + exact size.
 * Returns null for own-brand products and products without a parseable size,
 * because we refuse to claim identity without both a brand-neutral name and a size.
 */
export function identityKey(name: string, size: { value: number; unit: string } | null): string | null {
  if (!size) return null;
  const n = normText(stripTrailingSize(name));
  if (!n || n.split(' ').length < 2) return null; // too generic ("bananen") to claim identity
  if (ownBrandOf(n)) return null;
  return `${n}|${size.value}${size.unit}`;
}

/** Tokens of a name without own-brand prefix and size, used to find equivalents/alternatives. */
const RETAILER_WORDS = ['ah', 'jumbo', 'plus', 'dirk', '1 de beste', 'deka', 'hoogvliet', 'gwoon', 'spar', 'poiesz', 'vomar'];

/**
 * Name without the retailer's own-brand word and pack size. Sub-lines such as
 * "biologisch" or "excellent" are kept, so organic and regular products stay distinct.
 */
export function coreName(name: string): string {
  let n = normText(stripTrailingSize(name));
  for (const w of RETAILER_WORDS) {
    if (n.startsWith(w + ' ')) { n = n.slice(w.length).trim(); break; }
  }
  return n;
}

/** Turn free user text into a safe FTS5 query: every token is a prefix term, AND-ed. */
export function toFtsQuery(q: string): string | null {
  const tokens = normText(q)
    .split(' ')
    .filter((t) => t.length > 0)
    .slice(0, 8);
  if (!tokens.length) return null;
  return tokens.map((t) => `"${t.replace(/"/g, '')}"*`).join(' ');
}
