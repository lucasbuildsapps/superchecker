/**
 * Deterministic natural-language query understanding (Dutch + English).
 * Turns "high-protein yoghurt under €2 at Jumbo" into keywords + structured filters,
 * so most "smart" searches need no paid AI call.
 */
import { normText } from './normalize.js';

export interface ParsedQuery {
  keywords: string[];           // Dutch search terms (after translation)
  maxPriceCents?: number;
  maxKcal?: number;
  retailers: string[];
  diet: DietFlag[];
  sort?: 'price' | 'unit_price' | 'protein' | 'sugar' | 'kcal';
  interpretation: { kind: string; value: string }[];
}

export type DietFlag = 'high_protein' | 'low_sugar' | 'no_added_sugar' | 'lactose_free' | 'gluten_free' | 'vegan' | 'vegetarian' | 'organic' | 'low_fat' | 'low_salt';

// English → Dutch grocery vocabulary (most common items; product names in data are Dutch).
const EN_NL: Record<string, string> = {
  milk: 'melk', 'oat milk': 'haverdrank', 'almond milk': 'amandeldrank', 'soy milk': 'sojadrank', cheese: 'kaas', bread: 'brood',
  butter: 'boter', eggs: 'eieren', egg: 'ei', chicken: 'kip', beef: 'rund', pork: 'varken', 'minced meat': 'gehakt', mince: 'gehakt',
  fish: 'vis', salmon: 'zalm', tuna: 'tonijn', shrimp: 'garnalen', rice: 'rijst', pasta: 'pasta', potatoes: 'aardappelen', potato: 'aardappel',
  apple: 'appel', apples: 'appels', banana: 'banaan', bananas: 'bananen', orange: 'sinaasappel', oranges: 'sinaasappels', strawberries: 'aardbeien',
  tomato: 'tomaat', tomatoes: 'tomaten', onion: 'ui', onions: 'uien', garlic: 'knoflook', cucumber: 'komkommer', lettuce: 'sla',
  carrot: 'wortel', carrots: 'wortelen', spinach: 'spinazie', broccoli: 'broccoli', mushrooms: 'champignons', peppers: 'paprika', pepper: 'peper',
  sugar: 'suiker', salt: 'zout', flour: 'bloem', oil: 'olie', 'olive oil': 'olijfolie', vinegar: 'azijn', coffee: 'koffie', tea: 'thee',
  water: 'water', juice: 'sap', 'orange juice': 'sinaasappelsap', beer: 'bier', wine: 'wijn', chocolate: 'chocolade', cookies: 'koekjes',
  biscuits: 'koekjes', chips: 'chips', crisps: 'chips', cereal: 'ontbijtgranen', oats: 'havermout', oatmeal: 'havermout', muesli: 'muesli',
  yogurt: 'yoghurt', yoghurt: 'yoghurt', 'greek yoghurt': 'griekse yoghurt', 'greek yogurt': 'griekse yoghurt', cream: 'room', honey: 'honing',
  jam: 'jam', 'peanut butter': 'pindakaas', sausage: 'worst', ham: 'ham', bacon: 'spek', tofu: 'tofu', beans: 'bonen', lentils: 'linzen',
  chickpeas: 'kikkererwten', nuts: 'noten', 'ice cream': 'ijs', soup: 'soep', ketchup: 'ketchup', mayonnaise: 'mayonaise', mustard: 'mosterd',
  'toilet paper': 'toiletpapier', detergent: 'wasmiddel', 'washing powder': 'waspoeder', diapers: 'luiers', nappies: 'luiers', shampoo: 'shampoo',
  toothpaste: 'tandpasta', 'dish soap': 'afwasmiddel', bread_rolls: 'broodjes', rolls: 'broodjes', wraps: 'wraps', pizza: 'pizza', 'cottage cheese': 'huttenkase',
  quark: 'kwark', 'sour cream': 'zure room', 'whipped cream': 'slagroom', avocado: 'avocado', lemon: 'citroen', lime: 'limoen', grapes: 'druiven',
  pear: 'peer', pears: 'peren', 'sparkling water': 'bruisend water', cola: 'cola', snacks: 'snacks', breakfast: 'ontbijt',
};

const STOPWORDS = new Set([
  // en
  'i', 'want', 'a', 'an', 'the', 'find', 'me', 'some', 'for', 'with', 'and', 'or', 'of', 'cheap', 'cheapest', 'best', 'please', 'which',
  'supermarkets', 'supermarket', 'sell', 'sells', 'buy', 'where', 'can', 'get', 'is', 'are', 'that', 'to', 'in', 'my', 'show', 'any', 'products', 'product',
  'less', 'than', 'under', 'below', 'max', 'maximum', 'healthy', 'good', 'without', 'free', 'no', 'added', 'high', 'low', 'rich', 'at', 'from',
  // nl
  'ik', 'wil', 'een', 'de', 'het', 'voor', 'met', 'en', 'of', 'goedkoop', 'goedkoopste', 'goedkope', 'beste', 'graag', 'welke', 'supermarkt',
  'supermarkten', 'verkoopt', 'verkopen', 'kopen', 'waar', 'kan', 'is', 'zijn', 'die', 'dat', 'in', 'mijn', 'toon', 'zoek', 'minder', 'dan',
  'onder', 'maximaal', 'gezond', 'gezonde', 'zonder', 'vrij', 'toegevoegde', 'toegevoegd', 'hoog', 'laag', 'rijk', 'bij', 'van', 'euro', 'eur',
  'calorieen', 'calories', 'kcal', 'cal', 'per', 'stuk',
]);

const RETAILER_ALIASES: Record<string, string> = {
  ah: 'ah', 'albert heijn': 'ah', appie: 'ah', jumbo: 'jumbo', lidl: 'lidl', aldi: 'aldi', plus: 'plus', dirk: 'dirk', vomar: 'vomar',
  hoogvliet: 'hoogvliet', spar: 'spar', dekamarkt: 'dekamarkt', deka: 'dekamarkt', poiesz: 'poiesz', picnic: 'picnic', ekoplaza: 'ekoplaza',
};

const DIET_PATTERNS: [RegExp, DietFlag, string][] = [
  [/\b(high[ -]?protein|protein[ -]?rich|eiwitrijk[e]?|veel eiwit(ten)?|proteine|protein)\b/, 'high_protein', 'eiwitrijk'],
  [/\b(no added sugars?|without added sugars?|zonder toegevoegde? suiker[s]?|geen toegevoegde? suiker)\b/, 'no_added_sugar', 'zonder toegevoegde suiker'],
  [/\b(sugar[ -]?free|suikervrij[e]?|zonder suiker|low[ -]?sugar|weinig suiker|minder suiker)\b/, 'low_sugar', 'weinig suiker'],
  [/\b(lactose[ -]?(free|vrij[e]?)|without lactose|zonder lactose|dairy[ -]?free|zuivelvrij)\b/, 'lactose_free', 'lactosevrij'],
  [/\b(gluten[ -]?(free|vrij[e]?)|without gluten|zonder gluten)\b/, 'gluten_free', 'glutenvrij'],
  [/\b(vegan|veganistisch[e]?|plantaardig[e]?|plant[ -]based)\b/, 'vegan', 'vegan'],
  [/\b(vegetarian|vegetarisch[e]?|veggie)\b/, 'vegetarian', 'vegetarisch'],
  [/\b(organic|biologisch[e]?|bio)\b/, 'organic', 'biologisch'],
  [/\b(low[ -]?fat|fat[ -]?free|vetarm[e]?|mager[e]?|light|0% vet)\b/, 'low_fat', 'vetarm'],
  [/\b(low[ -]?salt|zoutarm[e]?|minder zout|weinig zout)\b/, 'low_salt', 'zoutarm'],
];

export function parseQuery(input: string): ParsedQuery {
  const interpretation: ParsedQuery['interpretation'] = [];
  let s = ' ' + input.toLowerCase().replace(/€\s*/g, '€') + ' ';
  const out: ParsedQuery = { keywords: [], retailers: [], diet: [], interpretation };

  // Calories: "less than 400 calories", "onder 400 kcal"
  const kcal = s.match(/(\d{2,4})\s*(?:kcal|calories|calorieen|calorieën|cal)\b/);
  if (kcal) {
    out.maxKcal = parseInt(kcal[1], 10);
    interpretation.push({ kind: 'max_kcal', value: `${out.maxKcal} kcal / 100 g` });
    s = s.replace(new RegExp(`(?:less than|under|below|max(?:imum)?|onder|minder dan|maximaal|<)?\\s*${kcal[0]}`), ' ');
  }
  // Price: "under €2", "onder 2 euro", "< 2,50", "max €3", "less than 2 euros", "tot €5"
  const price = s.match(/(?:under|below|less than|max(?:imum)?|onder|minder dan|maximaal|tot|<|goedkoper dan|cheaper than)\s*€?\s*(\d+(?:[.,]\d{1,2})?)\s*(?:euro'?s?|eur)?/);
  if (price) {
    out.maxPriceCents = Math.round(parseFloat(price[1].replace(',', '.')) * 100);
    interpretation.push({ kind: 'max_price', value: `€${(out.maxPriceCents / 100).toFixed(2)}` });
    s = s.replace(price[0], ' ');
  } else {
    const bare = s.match(/€(\d+(?:[.,]\d{1,2})?)/);
    if (bare) {
      out.maxPriceCents = Math.round(parseFloat(bare[1].replace(',', '.')) * 100);
      interpretation.push({ kind: 'max_price', value: `€${(out.maxPriceCents / 100).toFixed(2)}` });
      s = s.replace(bare[0], ' ');
    }
  }
  for (const [re, flag, label] of DIET_PATTERNS) {
    const m = s.match(re);
    if (m) {
      if (!(flag === 'low_sugar' && out.diet.includes('no_added_sugar'))) {
        out.diet.push(flag);
        interpretation.push({ kind: 'diet', value: label });
      }
      s = s.replace(m[0], ' ');
    }
  }
  if (/\b(cheapest|goedkoopste|cheap|goedkoop|goedkope)\b/.test(s)) out.sort = 'unit_price';
  if (out.diet.includes('high_protein') && !out.sort) out.sort = 'protein';

  // Retailers: "at jumbo", "bij de ah", or bare names
  for (const [alias, id] of Object.entries(RETAILER_ALIASES).sort((a, b) => b[0].length - a[0].length)) {
    const re = new RegExp(`\\b${alias}\\b`);
    if (re.test(s)) {
      if (!out.retailers.includes(id)) {
        out.retailers.push(id);
        interpretation.push({ kind: 'retailer', value: id });
      }
      s = s.replace(re, ' ');
    }
  }

  // Multi-word translations first, then single words.
  let text = normText(s);
  for (const [en, nl] of Object.entries(EN_NL).sort((a, b) => b[0].length - a[0].length)) {
    if (en.includes(' ') && new RegExp(`\\b${en}\\b`).test(text)) {
      text = text.replace(new RegExp(`\\b${en}\\b`), ` ${nl.replace(/ /g, '_')} `);
      interpretation.push({ kind: 'translated', value: `${en} → ${nl}` });
    }
  }
  for (const tok of text.split(' ')) {
    if (!tok) continue;
    let t = tok.replace(/_/g, ' ');
    if (STOPWORDS.has(t)) continue;
    if (/^\d+([.,]\d+)?$/.test(t)) continue;
    if (EN_NL[t] && EN_NL[t] !== t) {
      interpretation.push({ kind: 'translated', value: `${t} → ${EN_NL[t]}` });
      t = EN_NL[t];
    }
    out.keywords.push(t);
  }
  return out;
}
