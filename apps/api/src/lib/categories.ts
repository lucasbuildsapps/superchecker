/**
 * Lightweight Dutch grocery taxonomy, assigned from product names.
 * Dutch compounds are head-final ("geitenkaas" is cheese), so we match whole words
 * first (most specific rules first) and then word endings. Products that match
 * nothing stay uncategorised rather than guessed.
 */
import { normText } from './normalize.js';

/** Bump when the rules change, so existing databases are re-categorised on the next boot. */
export const CATEGORY_RULES_VERSION = 4;

export interface Category { id: string; nl: string; en: string; words: string[]; suffixes?: string[]; exclude?: string[] }

// Order matters: earlier categories win.
export const CATEGORIES: Category[] = [
  { id: 'baby', nl: 'Baby', en: 'Baby', words: ['luiers', 'babyvoeding', 'olvarit', 'zuigelingenvoeding', 'opvolgmelk', 'billendoekjes'] },
  { id: 'huisdier', nl: 'Huisdier', en: 'Pets', words: ['kattenvoer', 'hondenvoer', 'kattenbakvulling', 'hondensnacks', 'kattensnacks'], suffixes: ['kattenvoer', 'hondenvoer'] },
  { id: 'verzorging', nl: 'Verzorging', en: 'Personal care', words: ['shampoo', 'conditioner', 'tandpasta', 'deodorant', 'deospray', 'deoroller', 'douchegel', 'scheermesjes', 'zeep', 'handzeep', 'bodylotion', 'maandverband', 'tampons', 'tandenborstel', 'zonnebrand'] },
  { id: 'huishouden', nl: 'Huishouden', en: 'Household', words: ['wasmiddel', 'toiletpapier', 'keukenpapier', 'afwasmiddel', 'vaatwastabletten', 'wasverzachter', 'allesreiniger', 'vuilniszakken', 'wc', 'schoonmaakazijn', 'batterijen', 'aluminiumfolie', 'vershoudfolie', 'theelichten'], suffixes: ['reiniger', 'wasmiddel'] },
  { id: 'ontbijt', nl: 'Ontbijt & beleg', en: 'Breakfast & spreads', words: ['pindakaas', 'hagelslag', 'jam', 'chocoladepasta', 'muesli', 'havermout', 'cornflakes', 'granola', 'ontbijtkoek', 'vlokken', 'ontbijtgranen', 'honing', 'appelstroop', 'vruchtenhagel', 'speculoospasta', 'chocopasta'], suffixes: ['beleg', 'spread'] },
  { id: 'kaas', nl: 'Kaas', en: 'Cheese', words: ['kaas', 'brie', 'camembert', 'mozzarella', 'feta', 'parmezaan', 'gouda', 'cheddar', 'roomkaas', 'geitenkaas', 'smeerkaas', 'mascarpone', 'ricotta', 'burrata', 'halloumi', 'emmentaler', 'gruyere', 'kaasplakken'], suffixes: ['kaas'], exclude: ['cheetos', 'chipito', 'pepsels', 'chips', 'crackers', 'zoutjes', 'soepstengels', 'nibbits', 'wokkels', 'croissant', 'kaascroissant', 'tosti', 'pizza', 'kaasstengels', 'kaasbroodje', 'kaassaus', 'kaasuien'] },
  { id: 'zuivel', nl: 'Zuivel & eieren', en: 'Dairy & eggs', words: ['melk', 'yoghurt', 'kwark', 'vla', 'karnemelk', 'slagroom', 'kookroom', 'room', 'boter', 'roomboter', 'margarine', 'eieren', 'ei', 'skyr', 'zuivel', 'drinkyoghurt', 'creme fraiche', 'zure room', 'halfvolle', 'volle', 'magere', 'haverdrank', 'sojadrank', 'amandeldrank', 'kokosdrank', 'rijstdrank', 'melkdrank'], suffixes: ['yoghurt', 'kwark', 'melk', 'vla', 'drank'] },
  { id: 'brood', nl: 'Brood & bakkerij', en: 'Bread & bakery', words: ['brood', 'broodjes', 'bolletjes', 'stokbrood', 'croissants', 'croissant', 'beschuit', 'crackers', 'knackebrod', 'wraps', 'tortilla', 'pistolets', 'krentenbollen', 'afbakbroodjes', 'bagels', 'pita', 'naan', 'toast', 'rozijnenbrood', 'volkoren', 'meergranen'], suffixes: ['brood', 'broodjes', 'bollen'] },
  { id: 'groente', nl: 'Groente & aardappelen', en: 'Vegetables & potatoes', words: ['komkommer', 'tomaten', 'tomaat', 'paprika', 'ui', 'uien', 'knoflook', 'sla', 'spinazie', 'broccoli', 'bloemkool', 'wortelen', 'wortels', 'courgette', 'aubergine', 'champignons', 'prei', 'andijvie', 'boerenkool', 'zuurkool', 'sperziebonen', 'spruitjes', 'rodekool', 'witlof', 'aardappelen', 'aardappels', 'krieltjes', 'avocado', 'mais', 'radijs', 'bleekselderij', 'pompoen', 'zoete aardappel', 'rucola', 'ijsbergsla', 'groente', 'groenten', 'snoeptomaten', 'cherrytomaten', 'peterselie', 'bieslook', 'basilicum'], suffixes: ['sla', 'kool', 'tomaten'] },
  { id: 'fruit', nl: 'Fruit', en: 'Fruit', words: ['appels', 'appel', 'bananen', 'banaan', 'peren', 'peer', 'sinaasappels', 'mandarijnen', 'druiven', 'aardbeien', 'blauwe bessen', 'frambozen', 'kiwi', 'mango', 'ananas', 'meloen', 'watermeloen', 'citroen', 'citroenen', 'limoen', 'grapefruit', 'nectarines', 'perziken', 'pruimen', 'kersen', 'granaatappel', 'fruit', 'bessen'], suffixes: ['bessen', 'appels'] },
  { id: 'vlees', nl: 'Vlees & vleeswaren', en: 'Meat & cold cuts', words: ['kip', 'kipfilet', 'gehakt', 'rundergehakt', 'biefstuk', 'speklapjes', 'spek', 'bacon', 'ham', 'salami', 'worst', 'rookworst', 'braadworst', 'karbonade', 'schnitzel', 'shoarma', 'kipdijfilet', 'drumsticks', 'hamburgers', 'hamburger', 'ossenworst', 'filet americain', 'kalkoen', 'lamsvlees', 'varkenshaas', 'runderlappen', 'saucijzen', 'cervelaat', 'leverworst', 'rosbief', 'fricandeau', 'kipsate', 'gyros'], suffixes: ['worst', 'filet', 'gehakt', 'lapjes', 'vlees'], exclude: ['vegetarische', 'vega', 'vegan', 'plantaardige', 'visfilet'] },
  { id: 'vis', nl: 'Vis', en: 'Fish', words: ['zalm', 'tonijn', 'garnalen', 'kabeljauw', 'pangasius', 'haring', 'makreel', 'sardines', 'mosselen', 'kibbeling', 'lekkerbekje', 'visfilet', 'tilapia', 'forel', 'scampi', 'surimi', 'ansjovis', 'vissticks'], suffixes: ['zalm', 'vis'] },
  { id: 'vega', nl: 'Vegetarisch & vegan', en: 'Vegetarian & vegan', words: ['tofu', 'tempeh', 'falafel', 'vegaburger', 'vegetarische', 'vegetarisch', 'vegan', 'plantaardig', 'plantaardige', 'vega', 'seitan', 'hummus', 'hoemoes'] },
  { id: 'pasta', nl: 'Pasta, rijst & wereldkeuken', en: 'Pasta, rice & world food', words: ['pasta', 'spaghetti', 'penne', 'macaroni', 'fusilli', 'lasagne', 'tagliatelle', 'rijst', 'basmatirijst', 'zilvervliesrijst', 'noedels', 'mie', 'couscous', 'bulgur', 'quinoa', 'pastasaus', 'tomatensaus', 'pesto', 'curry', 'currypasta', 'kokosmelk', 'ketjap', 'sambal', 'tacos', 'taco', 'nasi', 'bami', 'risotto', 'gnocchi', 'tortellini', 'ravioli', 'bouillon', 'soep'], suffixes: ['saus', 'soep', 'rijst', 'pasta'] },
  { id: 'conserven', nl: 'Conserven, sauzen & kruiden', en: 'Tins, sauces & spices', words: ['ketchup', 'mayonaise', 'mosterd', 'olijfolie', 'zonnebloemolie', 'olie', 'azijn', 'zout', 'peper', 'kruiden', 'kruidenmix', 'bonen', 'kikkererwten', 'linzen', 'mais', 'tomatenpuree', 'augurken', 'olijven', 'suiker', 'bloem', 'bakmix', 'gist', 'paneermeel', 'satesaus', 'fritessaus', 'dressing', 'slasaus'], suffixes: ['kruiden', 'mix', 'olie'] },
  { id: 'snoep', nl: 'Snoep, koek & chips', en: 'Sweets, biscuits & crisps', words: ['chips', 'koekjes', 'koek', 'chocolade', 'chocoladereep', 'reep', 'snoep', 'drop', 'winegums', 'nootjes', 'pinda', 'pindas', 'noten', 'popcorn', 'stroopwafels', 'wafels', 'biscuits', 'kauwgom', 'pepermunt', 'mueslireep', 'zoutjes', 'borrelnootjes', 'tortillachips', 'cake', 'gevulde koeken', 'spekjes', 'toffees', 'bonbons', 'paaseitjes', 'pepernoten', 'kruidnoten', 'chocoladeletter', 'marsepein', 'speculaas'], suffixes: ['chips', 'koekjes', 'koek', 'reep', 'snoep', 'drop', 'noten'] },
  { id: 'diepvries', nl: 'Diepvries', en: 'Frozen', words: ['ijs', 'roomijs', 'diepvries', 'patat', 'friet', 'frites', 'pizza', 'loempia', 'kroketten', 'frikandellen', 'bitterballen', 'ijsjes'] },
  { id: 'koffie', nl: 'Koffie & thee', en: 'Coffee & tea', words: ['koffie', 'koffiebonen', 'koffiecups', 'koffiepads', 'espresso', 'cappuccino', 'thee', 'groene thee', 'rooibos', 'filterkoffie', 'oploskoffie', 'capsules'], suffixes: ['koffie', 'thee'] },
  { id: 'alcohol', nl: 'Bier & wijn', en: 'Beer & wine', words: ['bier', 'pils', 'wijn', 'rode wijn', 'witte wijn', 'rose', 'prosecco', 'cava', 'champagne', 'whisky', 'wodka', 'gin', 'rum', 'jenever', 'likeur', 'radler', 'cider', 'ipa', 'weizen', 'tripel', 'dubbel', 'merlot', 'chardonnay', 'sauvignon', 'shiraz', 'cabernet', 'malbec', 'pinot', 'rioja'], suffixes: ['bier', 'wijn', 'likeur'], exclude: ['alcoholvrij', '0.0', '0 0', 'alcoholvrije'] },
  { id: 'dranken', nl: 'Frisdrank, sap & water', en: 'Soft drinks, juice & water', words: ['cola', 'frisdrank', 'sap', 'jus', 'water', 'mineraalwater', 'spa', 'limonade', 'siroop', 'ijsthee', 'energydrink', 'tonic', 'sinas', 'cassis', 'sinaasappelsap', 'appelsap', 'smoothie', 'icetea', 'fanta', 'sprite', 'pepsi', 'alcoholvrij', 'alcoholvrije'], suffixes: ['sap', 'drank', 'water', 'limonade', 'siroop'] },
];

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));
export const categoryById = (id: string) => BY_ID.get(id);

export function categorize(coreName: string): string | null {
  const n = normText(coreName);
  if (!n) return null;
  const padded = ` ${n} `;
  const tokens = n.split(' ');
  for (const c of CATEGORIES) {
    if (c.exclude?.some((x) => padded.includes(` ${x} `) || tokens.includes(x))) continue;
    if (c.words.some((w) => padded.includes(` ${w} `))) return c.id;
  }
  // compounds: match on endings of words, e.g. "geitenkaas", "appelsap"
  for (const c of CATEGORIES) {
    if (!c.suffixes) continue;
    if (c.exclude?.some((x) => padded.includes(` ${x} `))) continue;
    if (tokens.some((t) => t.length > 4 && c.suffixes!.some((s) => t.endsWith(s) && t !== s))) return c.id;
  }
  return null;
}

/** If the whole query is a category word (e.g. "kaas", "cheese", "fruit"), return that category. */
export function categoryForQuery(keywords: string[]): string | null {
  const q = normText(keywords.join(' '));
  if (!q) return null;
  for (const c of CATEGORIES) {
    if (normText(c.nl) === q || normText(c.en) === q || c.id === q) return c.id;
  }
  const single: Record<string, string> = { melk: 'zuivel', milk: 'zuivel', yoghurt: 'zuivel', kwark: 'zuivel', boter: 'zuivel', butter: 'zuivel', vla: 'zuivel', room: 'zuivel', kip: 'vlees', gehakt: 'vlees', zalm: 'vis', pasta: 'pasta', rijst: 'pasta', noedels: 'pasta', appels: 'fruit', bananen: 'fruit', tomaten: 'groente', sla: 'groente', water: 'dranken', sap: 'dranken', cola: 'dranken', kaas: 'kaas', cheese: 'kaas', fruit: 'fruit', groente: 'groente', vlees: 'vlees', vis: 'vis', brood: 'brood', zuivel: 'zuivel', snoep: 'snoep', bier: 'alcohol', wijn: 'alcohol', frisdrank: 'dranken', koffie: 'koffie', thee: 'koffie', diepvries: 'diepvries', chips: 'snoep' };
  return single[q] ?? null;
}

/** OFF category tags → our category. Ordered: the first matching rule wins, specific before generic. */
const OFF_RULES: [RegExp, string][] = [
  [/en:(baby-foods|baby-milks|infant)/, 'baby'],
  [/en:(pet-food|cat-food|dog-food)|en:huisdier|kattenvoer|hondenvoer/i, 'huisdier'],
  [/en:alcoholic-beverages|en:beers|en:wines|en:spirits/, 'alcohol'],
  [/en:(coffees|teas|coffee-|tea-bags|herbal-teas)/, 'koffie'],
  [/en:(meat-analogues|meat-alternatives|vegan-burgers|tofu)/, 'vega'],
  [/en:frozen-/, 'diepvries'],
  [/en:cheeses\b/, 'kaas'],
  [/en:(milks|yogurts|dairy-desserts|creams|butters|fermented-milk|quarks)\b/, 'zuivel'],
  [/en:(breads|crispbreads|rusks|biscuits-and-crackers)\b/, 'brood'],
  [/en:(breakfast-cereals|sweet-spreads|chocolate-spreads|jams|honeys|mueslis|bread-coverings)\b/, 'ontbijt'],
  [/en:(fishes|seafood|smoked-fishes|canned-fishes)\b/, 'vis'],
  [/en:(meats|prepared-meats|sausages|hams|poultries)\b/, 'vlees'],
  [/en:(chips-and-fries|crisps|chocolates|candies|confectioneries|biscuits|cakes|sweet-snacks|salty-snacks|appetizers)\b/, 'snoep'],
  [/en:(pastas|rices|noodles)\b/, 'pasta'],
  [/en:(sauces|condiments|soups|canned-foods|canned-vegetables|meals)\b/, 'conserven'],
  [/en:(fruit-juices|juices-and-nectars|sodas|waters|carbonated-drinks|plant-based-beverages|beverages)\b/, 'dranken'],
  [/en:(fresh-fruits|fruits)\b/, 'fruit'],
  [/en:(fresh-vegetables|vegetables|salads)\b/, 'groente'],
];

export function categorizeFromOffTags(tags: string | null | undefined): string | null {
  if (!tags) return null;
  for (const [re, id] of OFF_RULES) if (re.test(tags)) return id;
  return null;
}

/** Brands whose whole range sits in one category; a brand name in front beats a word later in the name. */
export const BRAND_CATEGORY: Record<string, string> = {
  lu: 'snoep', 'mcvitie s': 'snoep', verkade: 'snoep', milka: 'snoep', haribo: 'snoep', cheetos: 'snoep', lay: 'snoep', 'lay s': 'snoep',
  doritos: 'snoep', pringles: 'snoep', croky: 'snoep', duyvis: 'snoep', mentos: 'snoep', oreo: 'snoep', 'tony s': 'snoep', twix: 'snoep',
  mars: 'snoep', snickers: 'snoep', 'kitkat': 'snoep', liga: 'snoep', sultana: 'snoep', peijnenburg: 'ontbijt', unox: 'conserven',
  taksi: 'dranken', fristi: 'dranken', chocomel: 'zuivel', coebergh: 'dranken', powerade: 'dranken', 'coca cola': 'dranken', pepsi: 'dranken',
  whiskas: 'huisdier', felix: 'huisdier', pedigree: 'huisdier', sheba: 'huisdier', pampers: 'baby', nutrilon: 'baby', olvarit: 'baby',
};

export function brandCategory(normName: string): string | null {
  for (const [b, c] of Object.entries(BRAND_CATEGORY)) if (normName === b || normName.startsWith(b + ' ')) return c;
  return null;
}

/** Non-grocery items (clothing, tools, home goods) that some price feeds include; they get no grocery category. */
const NONFOOD = /\b(pyjama|shirt|t-shirt|legging|broek|jurk|jas|vest|trui|sokken|sneakers|schoenen|slippers|ondergoed|boxershort|bh|beha|hoeslaken|dekbed|kussen|handdoek|douchehanddoek|badjas|douchekop|douchekopset|kleurboek|speelgoed|puzzel|lamp|ledlamp|luidspreker|koptelefoon|kabel|oplader|batterij(en)?|boormachine|schroevendraaier|gereedschap|keukenmes|messenset|koekenpan|pan|steelpan|wc-bril|wc bril|toiletbril|fietszadelhoes|fiets|tent|tuinslang|kerstverlichting|kerstboom|naaimachine|stofzuiger|multigroomer|scheerapparaat|strijkijzer|matras|gordijn|vloerkleed|fotolijst|kaars(en)?|plaid)\b/;

export function isNonFood(normName: string): boolean {
  return NONFOOD.test(normName);
}
