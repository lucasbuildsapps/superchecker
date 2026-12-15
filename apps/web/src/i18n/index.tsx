import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'nl' | 'en';

const nl = {
  'app.tagline': 'Slimmer boodschappen doen',
  'nav.search': 'Zoeken', 'nav.lists': 'Lijstjes', 'nav.scan': 'Scan', 'nav.assistant': 'Assistent', 'nav.more': 'Meer',
  'search.placeholder': 'Zoek een product, merk of wens…',
  'search.examples': 'Probeer bijvoorbeeld',
  'search.results': '{n} resultaten', 'search.none': 'Geen producten gevonden.', 'search.relaxed': 'Geen exacte match; dit komt het dichtst in de buurt.', 'home.categories': 'Of blader per categorie', 'search.category': 'Categorie', 'search.categoryHint': 'Indeling automatisch op naam en Open Food Facts; kan af en toe ernaast zitten.', 'common.remove': 'Verwijderen',
  'search.understood': 'Begrepen', 'search.sort.relevance': 'Beste match', 'search.sort.price': 'Laagste prijs', 'search.sort.unit_price': 'Prijs per kg/l',
  'search.loadmore': 'Meer laden', 'search.atStores': 'bij {n} winkels', 'search.atStore': 'bij 1 winkel',
  'home.title': 'Wat heb je nodig?',
  'home.data': 'Prijzen van {n} supermarkten, laatst bijgewerkt {date}.',
  'home.dataLink': 'Over onze data',
  'product.compare': 'Prijzen vergelijken', 'product.sameProduct': 'Dit product per winkel',
  'product.observed': 'gezien op {date}', 'product.thirdParty': 'Online schapprijs via open data',
  'product.noData': 'Geen prijsdata', 'product.noDataStores': 'Van deze winkels hebben we nog geen prijzen: {list}.',
  'product.promoUnknown': 'Aanbiedingen en bonuskaartprijzen zitten nog niet in onze bron.',
  'product.alternatives': 'Alternatieven', 'product.noAlternatives': 'Geen vergelijkbare producten gevonden.',
  'product.nutrition': 'Voedingswaarde per 100 g/ml', 'product.ingredients': 'Ingrediënten', 'product.allergens': 'Allergenen', 'product.traces': 'Kan sporen bevatten van',
  'product.factsSource': 'Bron: Open Food Facts', 'product.factsMatchExact': 'gekoppeld op merk, naam en verpakking',
  'product.factsMatchTokens': 'gekoppeld op merk, naam en verpakking (woordvolgorde verschilt)', 'product.factsMatchName': 'gekoppeld op merk en naam; verpakkingsgrootte kan verschillen',
  'product.noFacts': 'Nog geen ingrediënten of voedingswaarden voor dit product.',
  'product.history': 'Prijsverloop', 'product.addToList': 'Op lijstje', 'product.added': 'Toegevoegd aan {list}',
  'product.favourite': 'Favoriet', 'product.unfavourite': 'Favoriet ✓', 'product.perUnit': 'per {u}',
  'product.inStore': 'In de winkel', 'product.locationUnknown': 'Locatie in {store} nog onbekend.', 'product.addLocation': 'Locatie doorgeven',
  'product.viewAtRetailer': 'Bekijk bij winkel', 'product.compareSide': 'Vergelijk',
  'reason.own_brand': 'Huismerk', 'reason.cheaper_per_unit': '{d} goedkoper per kg/l', 'reason.pricier_per_unit': '{d} duurder per kg/l',
  'reason.better_nutriscore': 'Betere Nutri-Score ({d})', 'reason.less_sugar': 'Minder suiker ({d})', 'reason.more_protein': 'Meer eiwit ({d})', 'reason.less_salt': 'Minder zout ({d})',
  'lists.title': 'Boodschappenlijstjes', 'lists.new': 'Nieuw lijstje', 'lists.namePlaceholder': 'Naam, bijv. Weekboodschappen', 'lists.create': 'Maken',
  'lists.empty': 'Nog geen lijstjes. Maak er een, of voeg producten toe vanuit de zoekresultaten.',
  'lists.items': '{n} producten', 'lists.addFree': 'Iets toevoegen (bijv. "brood")', 'lists.add': 'Toevoegen',
  'lists.totalHint': 'laagste prijs per product', 'lists.optimize': 'Waar is het goedkoopst?', 'lists.delete': 'Lijstje verwijderen', 'lists.deleteConfirm': 'Weet je het zeker?',
  'lists.findProduct': 'Kies product', 'lists.unlinked': 'Nog niet gekoppeld aan een product',
  'opt.bestSingle': 'Goedkoopste in één winkel', 'opt.split': 'Verdeeld over twee winkels', 'opt.missing': '{n} niet beschikbaar',
  'opt.split_worth_it': 'Splitsen bespaart {s}; dat is meer dan de extra rit ({t}).', 'opt.split_not_worth_it': 'Splitsen bespaart maar {s}; één winkel is handiger.',
  'opt.split_for_availability': 'Met twee winkels heb je meer van je lijstje compleet.', 'opt.single_store': 'Alles in één winkel is hier het beste.',
  'opt.perStore': 'Totaal per winkel', 'opt.unpriced': '{n} items zonder prijs (niet gekoppeld)', 'opt.tripCost': 'Kosten extra rit', 'opt.retailers': 'Mijn winkels',
  'opt.disclaimer': 'Gebaseerd op online schapprijzen. Aanbiedingen niet meegeteld. Vergelijkbare producten: zelfde soort product (vaak huismerk), omgerekend naar dezelfde hoeveelheid.',
  'opt.equivalents': 'Ook vergelijkbare producten (huismerken) meenemen', 'opt.eqCount': '{n} vergelijkbaar', 'opt.instead': 'i.p.v. {name}',
  'scan.title': 'Product scannen', 'scan.start': 'Camera starten', 'scan.stop': 'Stoppen', 'scan.manual': 'Of typ de barcode', 'scan.lookup': 'Zoeken',
  'scan.notFound': 'Barcode {c} niet gevonden in Open Food Facts.', 'scan.noCamera': 'Camera niet beschikbaar. Typ de barcode hieronder.',
  'scan.noPrice': 'Dit product vonden we nog niet in de prijsdata van supermarkten.', 'scan.searchSimilar': 'Zoek vergelijkbare producten',
  'assistant.title': 'Boodschappenassistent', 'assistant.placeholder': 'Vraag iets, bijv. "gezond diner voor 2 onder €10"',
  'assistant.local': 'Basismodus (zonder AI): vraag naar producten ("havermelk onder €2"), "waar is … het goedkoopst", "alternatieven voor …" of "maak een lijst met melk, brood en eieren". Vrije vragen en maaltijdplannen vragen de AI-assistent (nog niet aan).',
  'assistant.ai': 'AI-assistent: antwoorden gebaseerd op echte producten en prijzen uit onze database.',
  'assistant.send': 'Verstuur', 'assistant.thinking': 'Even zoeken…', 'assistant.listCreated': 'Lijstje gemaakt', 'assistant.openList': 'Open lijstje',
  'stores.title': 'Winkels & plattegronden', 'stores.intro': 'Supermarkten publiceren geen productlocaties. Daarom bouwen we ze samen: kies je filiaal, teken de gangen en geef door waar producten liggen.',
  'stores.add': 'Filiaal toevoegen', 'stores.name': 'Naam (bijv. AH Utrecht Centrum)', 'stores.city': 'Plaats', 'stores.street': 'Straat (optioneel)',
  'stores.none': 'Nog geen filialen toegevoegd.', 'stores.mine': 'Mijn winkel', 'stores.setMine': 'Als mijn winkel instellen',
  'stores.unverified': 'Door gebruikers toegevoegd, niet geverifieerd', 'stores.zones': 'Gangen en afdelingen', 'stores.addZone': 'Zone toevoegen',
  'stores.zoneLabel': 'Naam (bijv. Gang 4 of Zuivel)', 'stores.drawHint': 'Sleep op de plattegrond om een zone te tekenen.',
  'stores.kind.aisle': 'Gang', 'stores.kind.department': 'Afdeling', 'stores.kind.entrance': 'Ingang', 'stores.kind.checkout': 'Kassa',
  'stores.route': 'Looproute voor lijstje', 'stores.routeUnknown': 'Locatie onbekend', 'stores.routeAisleOnly': 'Alleen gang bekend',
  'stores.confidence.high': 'Vaak bevestigd', 'stores.confidence.medium': 'Door gebruiker gemeld', 'stores.confidence.low': 'Onzeker',
  'stores.confirm': 'Klopt', 'stores.dispute': 'Klopt niet', 'stores.locate': 'Waar ligt dit?', 'stores.aisle': 'Gang', 'stores.shelf': 'Plank/vak (optioneel)',
  'stores.save': 'Opslaan', 'stores.searchPh': 'Plaats, straat of postcode', 'stores.nearMe': 'Bij mij', 'stores.geoErr': 'Locatie niet beschikbaar; zoek op plaats of postcode.', 'stores.mapped': '{z} vakken, {l} locaties', 'stores.fromOverture': 'adres: Overture Maps', 'stores.thanks': 'Bedankt! Je melding helpt anderen.', 'stores.noZones': 'Nog geen plattegrond. Teken de eerste zones.',
  'account.title': 'Account', 'account.anon': 'Je gebruikt Mandje zonder account. Je lijstjes worden op dit apparaat bewaard. Maak een account om ze overal te gebruiken.',
  'account.email': 'E-mail', 'account.password': 'Wachtwoord (min. 8 tekens)', 'account.register': 'Account maken', 'account.login': 'Inloggen', 'account.logout': 'Uitloggen',
  'account.loggedIn': 'Ingelogd als {e}', 'account.language': 'Taal', 'account.retailers': 'Mijn supermarkten', 'account.retailersHint': 'Gebruikt bij zoeken en de lijstjesvergelijking.',
  'account.favourites': 'Favorieten', 'account.error.email_taken': 'Dit e-mailadres is al in gebruik.', 'account.error.invalid_credentials': 'E-mail of wachtwoord klopt niet.',
  'drops.title': 'Goedkoper geworden', 'drops.hint': 'Schapprijzen die daalden tussen {from} en {to}, volgens de prijsdata. Niet per se een aanbieding.', 'fav.changesHint': 'Prijswijzigingen van de afgelopen week staan onder elk product.',
  'opt.nearMe': 'Alleen supermarkten bij mij (3 km)', 'opt.nearFound': 'Binnen 3 km: {list}', 'opt.nearNone': 'Geen supermarkten met prijsdata binnen 3 km gevonden.',
  'lists.offlineQueued': 'Geen verbinding: {n} wijziging(en) bewaard, wordt verstuurd zodra je weer online bent.',
  'product.packSizes': 'Andere verpakkingen', 'product.thisOne': 'deze', 'product.packSizesHint': 'Laagste prijs over alle winkels; groen = goedkoopst per kilo/liter.',
  'more.recipes': 'Recepten', 'recipes.title': 'Recepten', 'recipes.intro': 'Schrijf je eigen recepten en zie wat de ingrediënten kosten bij elke supermarkt.', 'recipes.new': 'Nieuw recept', 'recipes.empty': 'Nog geen recepten.', 'recipes.meta': '{n} ingrediënten · {s} personen', 'recipes.untitled': 'Recept', 'recipes.edit': 'Bewerken', 'recipes.name': 'Naam', 'recipes.namePh': 'bijv. Spaghetti bolognese', 'recipes.servings': 'Aantal personen', 'recipes.servingsN': '{s} personen', 'recipes.ingredients': 'Ingrediënten', 'recipes.ingredientsPh': '500 g rundergehakt\n1 ui\n2 teentjes knoflook\n1 blik tomatenblokjes\n400 g spaghetti', 'recipes.ingredientsHint': 'Eén ingrediënt per regel. We zoeken per supermarkt het best passende product.', 'recipes.instructions': 'Bereiding', 'recipes.save': 'Opslaan', 'recipes.cost': 'Wat kost het?', 'recipes.estimate': 'schatting', 'recipes.estimateHint': 'Hele verpakkingen tegen de huidige prijzen; producten zijn automatisch gekozen, controleer ze even.', 'recipes.store': 'Winkel', 'recipes.total': 'Totaal', 'recipes.perServing': 'P.p.', 'recipes.missing': '{n} niet gevonden', 'recipes.matched': 'automatisch gekozen', 'recipes.notFound': 'Niet gevonden bij deze winkel.', 'recipes.toList': 'Op boodschappenlijst zetten', 'recipes.newList': 'Nieuwe lijst', 'recipes.add': 'Toevoegen', 'recipes.delete': 'Recept verwijderen', 'recipes.planHint': 'Vink recepten aan voor je weekmenu: alles komt op één lijst, dubbele producten samengevoegd.', 'recipes.pick': '{name} kiezen', 'recipes.plan': '{n} recepten op één lijst', 'recipes.weekName': 'Weekmenu',
  'more.data': 'Over de data', 'more.stores': 'Winkels & plattegronden', 'more.account': 'Account & voorkeuren', 'more.favourites': 'Favorieten',
  'data.title': 'Waar komt de data vandaan?', 'data.prices': 'Prijzen', 'data.products': 'Productinformatie', 'data.locations': 'Locaties in de winkel',
  'data.status.prices': 'Prijzen beschikbaar', 'data.status.no_data': 'Nog geen prijsdata',
  'common.loading': 'Laden…', 'common.error': 'Er ging iets mis.', 'common.retry': 'Opnieuw', 'common.cancel': 'Annuleren', 'common.close': 'Sluiten', 'common.back': 'Terug',
  'common.offline': 'Je bent offline; je ziet opgeslagen gegevens.',
};

const en: typeof nl = {
  'app.tagline': 'Smarter grocery shopping',
  'nav.search': 'Search', 'nav.lists': 'Lists', 'nav.scan': 'Scan', 'nav.assistant': 'Assistant', 'nav.more': 'More',
  'search.placeholder': 'Search a product, brand or need…',
  'search.examples': 'Try for example',
  'search.results': '{n} results', 'search.none': 'No products found.', 'search.relaxed': 'No exact match; these are the closest.', 'home.categories': 'Or browse by category', 'search.category': 'Category', 'search.categoryHint': 'Sorted automatically by name and Open Food Facts; may occasionally be wrong.', 'common.remove': 'Remove',
  'search.understood': 'Understood', 'search.sort.relevance': 'Best match', 'search.sort.price': 'Lowest price', 'search.sort.unit_price': 'Price per kg/l',
  'search.loadmore': 'Load more', 'search.atStores': 'at {n} stores', 'search.atStore': 'at 1 store',
  'home.title': 'What do you need?',
  'home.data': 'Prices from {n} supermarkets, last updated {date}.',
  'home.dataLink': 'About our data',
  'product.compare': 'Compare prices', 'product.sameProduct': 'This product by store',
  'product.observed': 'seen on {date}', 'product.thirdParty': 'Online shelf price via open data',
  'product.noData': 'No price data', 'product.noDataStores': "We don't have prices from these stores yet: {list}.",
  'product.promoUnknown': 'Promotions and loyalty-card prices are not in our source yet.',
  'product.alternatives': 'Alternatives', 'product.noAlternatives': 'No comparable products found.',
  'product.nutrition': 'Nutrition per 100 g/ml', 'product.ingredients': 'Ingredients', 'product.allergens': 'Allergens', 'product.traces': 'May contain traces of',
  'product.factsSource': 'Source: Open Food Facts', 'product.factsMatchExact': 'matched on brand, name and pack size',
  'product.factsMatchTokens': 'matched on brand, name and pack size (word order differs)', 'product.factsMatchName': 'matched on brand and name; pack size may differ',
  'product.noFacts': 'No ingredients or nutrition data for this product yet.',
  'product.history': 'Price history', 'product.addToList': 'Add to list', 'product.added': 'Added to {list}',
  'product.favourite': 'Favourite', 'product.unfavourite': 'Favourite ✓', 'product.perUnit': 'per {u}',
  'product.inStore': 'In the store', 'product.locationUnknown': 'Location in {store} not known yet.', 'product.addLocation': 'Report location',
  'product.viewAtRetailer': 'View at store', 'product.compareSide': 'Compare',
  'reason.own_brand': 'Own brand', 'reason.cheaper_per_unit': '{d} cheaper per kg/l', 'reason.pricier_per_unit': '{d} more expensive per kg/l',
  'reason.better_nutriscore': 'Better Nutri-Score ({d})', 'reason.less_sugar': 'Less sugar ({d})', 'reason.more_protein': 'More protein ({d})', 'reason.less_salt': 'Less salt ({d})',
  'lists.title': 'Shopping lists', 'lists.new': 'New list', 'lists.namePlaceholder': 'Name, e.g. Weekly shop', 'lists.create': 'Create',
  'lists.empty': 'No lists yet. Create one, or add products from search results.',
  'lists.items': '{n} items', 'lists.addFree': 'Add something (e.g. "bread")', 'lists.add': 'Add',
  'lists.totalHint': 'lowest price per product', 'lists.optimize': 'Where is it cheapest?', 'lists.delete': 'Delete list', 'lists.deleteConfirm': 'Are you sure?',
  'lists.findProduct': 'Pick product', 'lists.unlinked': 'Not linked to a product yet',
  'opt.bestSingle': 'Cheapest single store', 'opt.split': 'Split across two stores', 'opt.missing': '{n} unavailable',
  'opt.split_worth_it': 'Splitting saves {s}, more than the extra trip ({t}).', 'opt.split_not_worth_it': 'Splitting only saves {s}; one store is easier.',
  'opt.split_for_availability': 'Two stores cover more of your list.', 'opt.single_store': 'One store is best here.',
  'opt.perStore': 'Total per store', 'opt.unpriced': '{n} items without price (not linked)', 'opt.tripCost': 'Extra trip cost', 'opt.retailers': 'My stores',
  'opt.disclaimer': 'Based on online shelf prices. Promotions not included. Comparable products: same kind of product (often own brand), scaled to the same amount.',
  'opt.equivalents': 'Include comparable products (own brands)', 'opt.eqCount': '{n} comparable', 'opt.instead': 'instead of {name}',
  'scan.title': 'Scan a product', 'scan.start': 'Start camera', 'scan.stop': 'Stop', 'scan.manual': 'Or type the barcode', 'scan.lookup': 'Look up',
  'scan.notFound': 'Barcode {c} not found in Open Food Facts.', 'scan.noCamera': 'Camera not available. Type the barcode below.',
  'scan.noPrice': "We haven't found this product in supermarket price data yet.", 'scan.searchSimilar': 'Search similar products',
  'assistant.title': 'Shopping assistant', 'assistant.placeholder': 'Ask something, e.g. "healthy dinner for 2 under €10"',
  'assistant.local': 'Basic mode (no AI): ask for products ("oat milk under €2"), "where is … cheapest", "alternatives to …" or "make a list with milk, bread and eggs". Open questions and meal plans need the AI assistant (not on yet).',
  'assistant.ai': 'AI assistant: answers based on real products and prices from our database.',
  'assistant.send': 'Send', 'assistant.thinking': 'Searching…', 'assistant.listCreated': 'List created', 'assistant.openList': 'Open list',
  'stores.title': 'Stores & maps', 'stores.intro': "Supermarkets don't publish product locations, so we build them together: pick your branch, draw the aisles and report where products are.",
  'stores.add': 'Add branch', 'stores.name': 'Name (e.g. AH Utrecht Centrum)', 'stores.city': 'City', 'stores.street': 'Street (optional)',
  'stores.none': 'No branches added yet.', 'stores.mine': 'My store', 'stores.setMine': 'Set as my store',
  'stores.unverified': 'Added by users, not verified', 'stores.zones': 'Aisles and departments', 'stores.addZone': 'Add zone',
  'stores.zoneLabel': 'Name (e.g. Aisle 4 or Dairy)', 'stores.drawHint': 'Drag on the map to draw a zone.',
  'stores.kind.aisle': 'Aisle', 'stores.kind.department': 'Department', 'stores.kind.entrance': 'Entrance', 'stores.kind.checkout': 'Checkout',
  'stores.route': 'Walking route for list', 'stores.routeUnknown': 'Location unknown', 'stores.routeAisleOnly': 'Aisle known only',
  'stores.confidence.high': 'Often confirmed', 'stores.confidence.medium': 'Reported by a user', 'stores.confidence.low': 'Uncertain',
  'stores.confirm': 'Correct', 'stores.dispute': 'Wrong', 'stores.locate': 'Where is this?', 'stores.aisle': 'Aisle', 'stores.shelf': 'Shelf (optional)',
  'stores.save': 'Save', 'stores.searchPh': 'Town, street or postcode', 'stores.nearMe': 'Near me', 'stores.geoErr': 'Location unavailable; search by town or postcode.', 'stores.mapped': '{z} zones, {l} locations', 'stores.fromOverture': 'address: Overture Maps', 'stores.thanks': 'Thanks! Your report helps others.', 'stores.noZones': 'No map yet. Draw the first zones.',
  'account.title': 'Account', 'account.anon': 'You are using Mandje without an account. Your lists are kept on this device. Create an account to use them everywhere.',
  'account.email': 'Email', 'account.password': 'Password (min. 8 characters)', 'account.register': 'Create account', 'account.login': 'Log in', 'account.logout': 'Log out',
  'account.loggedIn': 'Logged in as {e}', 'account.language': 'Language', 'account.retailers': 'My supermarkets', 'account.retailersHint': 'Used for search and list comparison.',
  'account.favourites': 'Favourites', 'account.error.email_taken': 'This email is already in use.', 'account.error.invalid_credentials': 'Wrong email or password.',
  'drops.title': 'Cheaper now', 'drops.hint': 'Shelf prices that dropped between {from} and {to}, according to the price data. Not necessarily a promotion.', 'fav.changesHint': 'Price changes from the past week are shown under each product.',
  'opt.nearMe': 'Only supermarkets near me (3 km)', 'opt.nearFound': 'Within 3 km: {list}', 'opt.nearNone': 'No supermarkets with price data found within 3 km.',
  'lists.offlineQueued': 'No connection: {n} change(s) saved, will be sent when you are back online.',
  'product.packSizes': 'Other pack sizes', 'product.thisOne': 'this one', 'product.packSizesHint': 'Lowest price across stores; green = cheapest per kg/litre.',
  'more.recipes': 'Recipes', 'recipes.title': 'Recipes', 'recipes.intro': 'Write your own recipes and see what the ingredients cost at each supermarket.', 'recipes.new': 'New recipe', 'recipes.empty': 'No recipes yet.', 'recipes.meta': '{n} ingredients · serves {s}', 'recipes.untitled': 'Recipe', 'recipes.edit': 'Edit', 'recipes.name': 'Name', 'recipes.namePh': 'e.g. Spaghetti bolognese', 'recipes.servings': 'Servings', 'recipes.servingsN': 'serves {s}', 'recipes.ingredients': 'Ingredients', 'recipes.ingredientsPh': '500 g rundergehakt\n1 ui\n2 teentjes knoflook\n1 blik tomatenblokjes\n400 g spaghetti', 'recipes.ingredientsHint': 'One ingredient per line (Dutch product names match best). We pick the best matching product at each supermarket.', 'recipes.instructions': 'Method', 'recipes.save': 'Save', 'recipes.cost': 'What does it cost?', 'recipes.estimate': 'estimate', 'recipes.estimateHint': 'Whole packs at current prices; products are picked automatically, so check them.', 'recipes.store': 'Store', 'recipes.total': 'Total', 'recipes.perServing': 'Per serving', 'recipes.missing': '{n} not found', 'recipes.matched': 'picked automatically', 'recipes.notFound': 'Not found at this store.', 'recipes.toList': 'Add to shopping list', 'recipes.newList': 'New list', 'recipes.add': 'Add', 'recipes.delete': 'Delete recipe', 'recipes.planHint': 'Tick recipes for your week menu: everything goes on one list, with duplicate products merged.', 'recipes.pick': 'Pick {name}', 'recipes.plan': 'Put {n} recipes on one list', 'recipes.weekName': 'Week menu',
  'more.data': 'About the data', 'more.stores': 'Stores & maps', 'more.account': 'Account & preferences', 'more.favourites': 'Favourites',
  'data.title': 'Where does the data come from?', 'data.prices': 'Prices', 'data.products': 'Product information', 'data.locations': 'In-store locations',
  'data.status.prices': 'Prices available', 'data.status.no_data': 'No price data yet',
  'common.loading': 'Loading…', 'common.error': 'Something went wrong.', 'common.retry': 'Retry', 'common.cancel': 'Cancel', 'common.close': 'Close', 'common.back': 'Back',
  'common.offline': "You're offline; showing saved data.",
};

export type TKey = keyof typeof nl;
const DICTS: Record<Lang, typeof nl> = { nl, en };

interface I18n { lang: Lang; setLang: (l: Lang) => void; t: (k: TKey, vars?: Record<string, string | number>) => string; fmtPrice: (c: number | null | undefined) => string; fmtDate: (iso: string) => string }
const Ctx = createContext<I18n | null>(null);

function initialLang(): Lang {
  const saved = localStorage.getItem('mandje.lang');
  if (saved === 'nl' || saved === 'en') return saved;
  return navigator.language?.toLowerCase().startsWith('nl') ? 'nl' : 'en';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (l: Lang) => { localStorage.setItem('mandje.lang', l); setLangState(l); };
  const t = (k: TKey, vars?: Record<string, string | number>) => {
    let s: string = DICTS[lang][k] ?? nl[k] ?? k;
    if (vars) for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, String(b));
    return s;
  };
  const nf = new Intl.NumberFormat(lang === 'nl' ? 'nl-NL' : 'en-NL', { style: 'currency', currency: 'EUR' });
  const fmtPrice = (c: number | null | undefined) => (c == null ? '–' : nf.format(c / 100));
  const df = new Intl.DateTimeFormat(lang === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtDate = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? iso : df.format(d); };
  return <Ctx.Provider value={{ lang, setLang, t, fmtPrice, fmtDate }}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const c = useContext(Ctx);
  if (!c) throw new Error('I18nProvider missing');
  return c;
}
