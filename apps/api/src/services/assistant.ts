/**
 * Shopping assistant.
 *
 * Provider-agnostic: the app talks to `AssistantProvider`. Two implementations:
 *  - LocalProvider: deterministic, free. Parses the request with the same query
 *    understanding as search and answers from the database. Always available.
 *  - ClaudeProvider: uses Claude with tools that query *our* database, so it can only
 *    recommend real products with real prices. Enabled when ANTHROPIC_API_KEY is set.
 *
 * To add another LLM vendor, implement AssistantProvider and register it in getProvider().
 */
import Anthropic from '@anthropic-ai/sdk';
import type { DB } from '../db/index.js';
import { search } from './search.js';
import { getAlternatives, getProduct } from './products.js';
import { addItem, createList, listLists } from './lists.js';

export interface AssistantMessage { role: 'user' | 'assistant'; content: string }
export interface AssistantProductRef { id: number; name: string; size_text: string | null; price_cents: number | null; retailer_id?: string }
export interface AssistantReply {
  provider: 'local' | 'claude';
  text: string;
  products: AssistantProductRef[];
  list_id?: string;
  actions: { type: string; detail: string }[];
}

export interface AssistantContext { db: DB; userId: string; lang: 'nl' | 'en' }

export interface AssistantProvider {
  name: 'local' | 'claude';
  reply(ctx: AssistantContext, history: AssistantMessage[]): Promise<AssistantReply>;
}

const euro = (c: number | null | undefined) => (c == null ? '?' : `€${(c / 100).toFixed(2).replace('.', ',')}`);

// ---------------------------------------------------------------------------------
// Local (no AI cost)
// ---------------------------------------------------------------------------------
/** Conversational words that are not part of the product query. */
const FILLER = /\b(ik zoek|ik wil|ik heb|nodig|graag|kun je|kan je|kunt u|zoek|vind|geef me|laat zien|toon|waar is|waar zijn|waar koop ik|wat kost|wat kosten|hoeveel kost|hoeveel kosten|is er|zijn er|het|de|een|i need|i want|i'm looking for|looking for|find|show me|where can i buy|where is|where are|how much is|how much are|what does|cost|costs|is there|are there|please|the|a|an|some|voor|to|for|pak|pakje|pakken|pot|potje|fles|flesje|zak|zakje|blik|blikje|doos|bottle|pack|jar|can|bag)\b/gi;
const CHEAPEST = /\b(goedkoopst[e]?|het goedkoopst|voordeligst[e]?|cheapest|lowest price|least expensive)\b/i;
const LIST_INTENT = /\b(maak|zet|create|make|put)\b.*\b(lijst(je)?|boodschappenlijst|list|shopping list)\b|\b(lijst(je)?|list)\s+(met|with|for)\b/i;
const ALT_INTENT = /\b(alternatie(f|ven)|vervang(er|ing)?|goedkoper dan|instead of|alternatives?( (to|for))?|cheaper than|swap)\b/i;

export function cleanQuery(text: string) {
  return text.replace(/[?!.]+/g, ' ').replace(CHEAPEST, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
}

/** "maak een lijst met melk, brood en 2 kaas" → ["melk", "brood", "2 kaas"] */
export function listItemsFrom(text: string) {
  const m = text.match(/\b(?:met|with|for|voor)\b\s*:?\s*(.+)$/i);
  const body = (m ? m[1] : text.replace(LIST_INTENT, ' ')).replace(/[?!.]+$/g, '');
  return body.split(/\s*(?:,|;|\n|\ben\b|\band\b|\+)\s*/i).map((x) => x.trim()).filter((x) => x.length >= 2).slice(0, 25);
}

export class LocalProvider implements AssistantProvider {
  name = 'local' as const;
  async reply(ctx: AssistantContext, history: AssistantMessage[]): Promise<AssistantReply> {
    const last = history.filter((m) => m.role === 'user').at(-1)?.content ?? '';
    const en = ctx.lang === 'en';
    const ref = (p: { id: number; name: string; size_text: string | null; price_cents: number | null; offers: { retailer_id: string }[] }) =>
      ({ id: p.id, name: p.name, size_text: p.size_text, price_cents: p.price_cents, retailer_id: p.offers[0]?.retailer_id });
    const line = (p: { name: string; size_text: string | null; price_cents: number | null; offers: { retailer_id: string }[] }) =>
      `• ${p.name}${p.size_text ? ` (${p.size_text})` : ''}: ${euro(p.price_cents)}${p.offers[0] ? ` @ ${p.offers[0].retailer_id.toUpperCase()}` : ''}`;

    // 1. "make a list with milk, bread and cheese"
    if (LIST_INTENT.test(last)) {
      const wanted = listItemsFrom(last);
      if (wanted.length) {
        const list = createList(ctx.db, ctx.userId, en ? 'Shopping list' : 'Boodschappen') as unknown as { id: string };
        const found: AssistantProductRef[] = []; const missing: string[] = [];
        for (const w of wanted) {
          const qm = w.match(/^(\d{1,2})\s*(?:x|×|keer|pakken|packs?)\s+(.+)$/i); // "2x melk"; "6 eieren" stays one product
          const qty = qm ? Number(qm[1]) : 1;
          const hit = search(ctx.db, { q: cleanQuery(qm ? qm[2] : w), limit: 1 }).items[0];
          if (hit) { addItem(ctx.db, list.id, { product_id: hit.id, quantity: qty }); found.push(ref(hit)); }
          else { addItem(ctx.db, list.id, { free_text: w, quantity: qty }); missing.push(w); }
        }
        return {
          provider: 'local', list_id: list.id, products: found, actions: [{ type: 'list_created', detail: String(wanted.length) }],
          text: [en ? `I made a list with ${wanted.length} items. I picked the best match for each; you can swap them in the list.` : `Ik heb een lijst gemaakt met ${wanted.length} items. Per item koos ik de beste match; je kunt ze in de lijst nog wisselen.`,
            ...found.map((p) => `• ${p.name}${p.size_text ? ` (${p.size_text})` : ''}`),
            ...(missing.length ? [en ? `Not found, added as text: ${missing.join(', ')}` : `Niet gevonden, als tekst toegevoegd: ${missing.join(', ')}`] : []),
            '', en ? 'Open the list to see which store is cheapest for all of it.' : 'Open de lijst om te zien welke winkel voor alles het goedkoopst is.'].join('\n'),
        };
      }
    }

    const q = cleanQuery(last.replace(ALT_INTENT, ' '));
    const cheapest = CHEAPEST.test(last);

    // 2. "alternatives to / cheaper than X"
    if (ALT_INTENT.test(last) && q) {
      const base = search(ctx.db, { q, limit: 1 }).items[0];
      if (base) {
        const top = (getAlternatives(ctx.db, base.id)?.items ?? []).slice(0, 6);
        if (top.length) {
          return {
            provider: 'local', actions: [],
            products: [ref(base), ...top.map(ref)],
            text: [en ? `Alternatives to ${base.name} (${euro(base.price_cents)}):` : `Alternatieven voor ${base.name} (${euro(base.price_cents)}):`,
              ...top.map((a) => `• ${a.name}${a.size_text ? ` (${a.size_text})` : ''}: ${euro(a.price_cents)}`),
              '', en ? 'Tap one to compare prices per store and nutrition.' : 'Tik erop om prijzen per winkel en voedingswaarden te vergelijken.'].join('\n'),
          };
        }
      }
    }

    // 3. product search, optionally "cheapest"
    const r = search(ctx.db, { q: q || last, limit: 6, sort: cheapest ? 'unit_price' : 'relevance' });
    if (!r.items.length) {
      return { provider: 'local', products: [], actions: [], text: en
        ? "I couldn't find matching products in our price data. Try naming a product, e.g. \"oat milk under €2\", or ask \"make a list with milk, bread and eggs\"."
        : 'Ik vond geen passende producten in onze prijsdata. Noem een product, bijv. "havermelk onder €2", of vraag "maak een lijst met melk, brood en eieren".' };
    }
    const understood = r.parsed.interpretation.map((i) => i.value).join(', ');
    const head = cheapest
      ? (en ? `Cheapest per kg/litre for "${q}":` : `Goedkoopst per kilo/liter voor "${q}":`)
      : en ? `Here is what I found${understood ? ` (understood: ${understood})` : ''}${r.relaxed ? ' (closest matches)' : ''}:`
        : `Dit heb ik gevonden${understood ? ` (begrepen: ${understood})` : ''}${r.relaxed ? ' (beste benaderingen)' : ''}:`;
    const foot = en
      ? 'Prices are online shelf prices from the latest data snapshot. Tap a product to compare stores. Tip: ask "alternatives to …" or "make a list with …".'
      : 'Prijzen zijn online schapprijzen uit de laatste data-update. Tik op een product om winkels te vergelijken. Tip: vraag "alternatieven voor …" of "maak een lijst met …".';
    return { provider: 'local', actions: [], text: [head, ...r.items.map(line), '', foot].join('\n'), products: r.items.map(ref) };
  }
}

// ---------------------------------------------------------------------------------
// Claude
// ---------------------------------------------------------------------------------
const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'search_products',
    description: 'Search the Dutch supermarket product database (real products with current online shelf prices). Query in Dutch product words works best (e.g. "halfvolle melk", "kipfilet"). Supports filters inside the query such as "onder €2", "eiwitrijk", "lactosevrij", "vegan", "biologisch", and retailer names. Returns up to `limit` products with the lowest price and which retailers sell them.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search text, Dutch preferred.' },
        retailers: { type: 'array', items: { type: 'string' }, description: 'Optional retailer ids: ah, jumbo, lidl, plus, dirk, vomar, hoogvliet, spar, dekamarkt, poiesz.' },
        sort: { type: 'string', enum: ['relevance', 'price', 'unit_price'] },
        limit: { type: 'integer', minimum: 1, maximum: 15 },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_product',
    description: 'Get full details of one product: prices per retailer with observation dates, nutrition per 100g, ingredients and allergens when known (from Open Food Facts).',
    input_schema: { type: 'object', properties: { product_id: { type: 'integer' } }, required: ['product_id'], additionalProperties: false },
  },
  {
    name: 'find_alternatives',
    description: 'Find cheaper / own-brand / healthier alternatives to a product, with reasons backed by data.',
    input_schema: { type: 'object', properties: { product_id: { type: 'integer' } }, required: ['product_id'], additionalProperties: false },
  },
  {
    name: 'create_shopping_list',
    description: "Create a shopping list in the user's account with the given products. Only use product ids returned by search_products.",
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        items: { type: 'array', items: { type: 'object', properties: { product_id: { type: 'integer' }, quantity: { type: 'integer', minimum: 1 } }, required: ['product_id'], additionalProperties: false } },
      },
      required: ['name', 'items'],
      additionalProperties: false,
    },
  },
];

const SYSTEM = `You are Mandje's shopping assistant for supermarkets in the Netherlands.
Ground rules:
- Only recommend products returned by your tools. Never invent products, prices, promotions or store locations.
- Prices are online shelf prices observed by an open dataset on a given date; say so briefly when giving totals. Promotions and loyalty-card prices are not in the data.
- Nutrition is from Open Food Facts and is only available for some products; don't claim health benefits without that data.
- Search with Dutch product words. When planning meals or recipes, search each ingredient, pick sensible pack sizes, and add up the cost using the prices returned.
- Ask a clarifying question only when the request is truly ambiguous; otherwise make reasonable assumptions and state them.
- Keep answers short and practical, use bullet lists, and show prices like €1,99. Answer in the user's language (Dutch or English).
- When the user wants a list, call create_shopping_list.`;

export class ClaudeProvider implements AssistantProvider {
  name = 'claude' as const;
  private client = new Anthropic();
  private model = process.env.ASSISTANT_MODEL ?? 'claude-opus-5-5';

  async reply(ctx: AssistantContext, history: AssistantMessage[]): Promise<AssistantReply> {
    const messages: Anthropic.Beta.BetaMessageParam[] = history.slice(-12).map((m) => ({ role: m.role, content: m.content }));
    const products = new Map<number, AssistantProductRef>();
    const actions: AssistantReply['actions'] = [];
    let listId: string | undefined;

    for (let turn = 0; turn < 8; turn++) {
      const res = await this.client.beta.messages.create({
        model: this.model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: (process.env.ASSISTANT_EFFORT as 'low' | 'medium' | 'high') ?? 'low' },
        tools: TOOLS,
        system: [
          { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: `User interface language: ${ctx.lang}. Today: ${new Date().toISOString().slice(0, 10)}.` },
        ],
        messages,
      } as never) as Anthropic.Beta.BetaMessage;

      if (res.stop_reason === 'refusal') {
        return { provider: 'claude', text: ctx.lang === 'en' ? "Sorry, I can't help with that request." : 'Sorry, daar kan ik niet mee helpen.', products: [], actions };
      }
      messages.push({ role: 'assistant', content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
      const toolUses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      if (res.stop_reason !== 'tool_use' || !toolUses.length) {
        const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text).join('\n').trim();
        return { provider: 'claude', text, products: Array.from(products.values()).slice(0, 12), list_id: listId, actions };
      }
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const tu of toolUses) {
        try {
          const out = this.runTool(ctx, tu.name, tu.input as Record<string, unknown>, products, actions);
          if (out && typeof out === 'object' && 'list_id' in out) listId = (out as { list_id: string }).list_id;
          results.push({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(out) });
        } catch (e) {
          results.push({ type: 'tool_result', tool_use_id: tu.id, content: `Error: ${(e as Error).message}`, is_error: true });
        }
      }
      messages.push({ role: 'user', content: results });
    }
    return { provider: 'claude', text: ctx.lang === 'en' ? 'That took too many steps; please make the request more specific.' : 'Dat werden te veel stappen; maak je vraag wat specifieker.', products: Array.from(products.values()), actions };
  }

  private runTool(ctx: AssistantContext, name: string, input: Record<string, unknown>, products: Map<number, AssistantProductRef>, actions: AssistantReply['actions']) {
    const { db } = ctx;
    switch (name) {
      case 'search_products': {
        if (typeof input.query !== 'string') throw new Error('query required');
        const r = search(db, { q: input.query, retailers: Array.isArray(input.retailers) ? (input.retailers as string[]) : undefined,
          sort: input.sort as 'price' | undefined, limit: Math.min(Number(input.limit) || 8, 15) });
        for (const p of r.items) products.set(p.id, { id: p.id, name: p.name, size_text: p.size_text, price_cents: p.price_cents, retailer_id: p.offers[0]?.retailer_id });
        return { total: r.total, items: r.items.map((p) => ({ product_id: p.id, name: p.name, size: p.size_text, lowest_price_eur: p.price_cents != null ? p.price_cents / 100 : null,
          unit_price_eur: p.unit_price_cents != null ? `${(p.unit_price_cents / 100).toFixed(2)}/${p.unit_basis}` : null,
          retailers: p.offers.map((o) => `${o.retailer_id}:${(o.price_cents / 100).toFixed(2)}`), kcal_100g: p.nutrition?.energy_kcal, protein_100g: p.nutrition?.protein, sugars_100g: p.nutrition?.sugars })) };
      }
      case 'get_product': {
        const d = getProduct(db, Number(input.product_id));
        if (!d) throw new Error('product not found');
        const f = d.facts as Record<string, unknown> | null;
        return { name: d.product.name, size: d.product.size_text,
          offers: (d.offers as unknown as { retailer_id: string; price_cents: number; observed_at: string }[]).map((o) => ({ retailer: o.retailer_id, price_eur: o.price_cents / 100, observed: o.observed_at.slice(0, 10) })),
          facts: f ? { ingredients: f.ingredients, allergens: f.allergens, traces: f.traces, nutriscore: f.nutriscore, per_100g: { kcal: f.energy_kcal, fat: f.fat, saturated_fat: f.saturated_fat, carbs: f.carbs, sugars: f.sugars, fiber: f.fiber, protein: f.protein, salt: f.salt } } : 'no nutrition data' };
      }
      case 'find_alternatives': {
        const a = getAlternatives(db, Number(input.product_id), 8);
        if (!a) throw new Error('product not found');
        for (const p of a.items) products.set(p.id, { id: p.id, name: p.name, size_text: p.size_text, price_cents: p.price_cents });
        return a.items.map((p) => ({ product_id: p.id, name: p.name, size: p.size_text, lowest_price_eur: p.price_cents != null ? p.price_cents / 100 : null, reasons: p.reasons }));
      }
      case 'create_shopping_list': {
        const items = (input.items as { product_id: number; quantity?: number }[]) ?? [];
        const list = createList(db, ctx.userId, String(input.name || "Boodschappen")) as unknown as { id: string };
        let added = 0;
        for (const it of items) { try { addItem(db, list.id, { product_id: it.product_id, quantity: it.quantity ?? 1 }); added++; } catch { /* skip unknown ids */ } }
        actions.push({ type: 'list_created', detail: String(input.name) });
        return { list_id: list.id, added, existing_lists: (listLists(db, ctx.userId) as unknown[]).length };
      }
      default: throw new Error(`unknown tool ${name}`);
    }
  }
}

export function getProvider(): AssistantProvider {
  return process.env.ANTHROPIC_API_KEY ? new ClaudeProvider() : new LocalProvider();
}
