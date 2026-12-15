import { describe, expect, it } from 'vitest';
import { categorize, categorizeFromOffTags, categoryForQuery } from '../src/lib/categories.js';
import { parseSize, unitPrice, parseSizeFromNameOrField } from '../src/lib/units.js';
import { identityKey, normText, ownBrandOf, stripTrailingSize, coreName } from '../src/lib/normalize.js';
import { parseQuery } from '../src/lib/query.js';

describe('parseSize', () => {
  it.each([
    ['500 g', 500, 'g'], ['Per 1200 ml', 1200, 'ml'], ['1,5 liter', 1500, 'ml'], ['6 x 33 cl', 1980, 'ml'], ['0.169 kg', 169, 'g'],
    ['20 stuks', 20, 'piece'], ['500GR', 500, 'g'], ['50 Centiliter', 500, 'ml'], ['per stuk', 1, 'piece'], ['1 Liter', 1000, 'ml'],
  ])('%s', (raw, value, unit) => {
    expect(parseSize(raw)).toMatchObject({ value, unit });
  });
  it('flags approximate weights', () => expect(parseSize('ca. 160 g')?.approximate).toBe(true));
  it('rejects unknown units and empty input', () => {
    expect(parseSize('10 wasbeurten')).toBeNull();
    expect(parseSize('')).toBeNull();
    expect(parseSize('2 pers | 30 min')).toBeNull();
  });
  it('falls back to a size at the end of the name', () => {
    expect(parseSizeFromNameOrField('', 'Jumbo Roombrie 60+ ca. 160 g')).toMatchObject({ value: 160, unit: 'g' });
  });
});

describe('unitPrice', () => {
  it('per kg / l / piece', () => {
    expect(unitPrice(199, { value: 500, unit: 'g', approximate: false })).toEqual({ cents: 398, basis: 'kg' });
    expect(unitPrice(150, { value: 1500, unit: 'ml', approximate: false })).toEqual({ cents: 100, basis: 'l' });
    expect(unitPrice(300, { value: 6, unit: 'piece', approximate: false })).toEqual({ cents: 50, basis: 'piece' });
    expect(unitPrice(300, null)).toBeNull();
  });
});

describe('normalize', () => {
  it('normalizes text', () => expect(normText("Hellmann's Mayonaise  Réal")).toBe('hellmanns mayonaise real'));
  it('strips trailing sizes', () => expect(stripTrailingSize('Vers Aan Tafel Witlofschotel 520 g')).toBe('Vers Aan Tafel Witlofschotel'));
  it('detects own brands', () => {
    expect(ownBrandOf('ah halfvolle melk')).toBe('ah');
    expect(ownBrandOf('1 de beste pindakaas')).toBe('1 de beste');
    expect(ownBrandOf('calve pindakaas')).toBeNull();
  });
  it('never gives own-brand or sizeless products an identity key', () => {
    expect(identityKey('AH Halfvolle melk', { value: 1000, unit: 'ml' })).toBeNull();
    expect(identityKey('Calvé Pindakaas', null)).toBeNull();
    expect(identityKey('Calvé Pindakaas', { value: 350, unit: 'g' })).toBe('calve pindakaas|350g');
  });
  it('core name drops own brand and size', () => expect(coreName('Jumbo Halfvolle Melk 1 l')).toBe('halfvolle melk'));
});

describe('parseQuery', () => {
  it('price, diet and translation', () => {
    const q = parseQuery('I want a high-protein yoghurt under €2');
    expect(q.maxPriceCents).toBe(200);
    expect(q.diet).toContain('high_protein');
    expect(q.keywords).toEqual(['yoghurt']);
  });
  it('Dutch price and retailer', () => {
    const q = parseQuery('lactosevrije melk bij Jumbo onder 1,50 euro');
    expect(q.maxPriceCents).toBe(150);
    expect(q.retailers).toEqual(['jumbo']);
    expect(q.diet).toContain('lactose_free');
    expect(q.keywords).toEqual(['melk']);
  });
  it('calories are not mistaken for a price', () => {
    const q = parseQuery('healthy breakfast with less than 400 calories');
    expect(q.maxKcal).toBe(400);
    expect(q.maxPriceCents).toBeUndefined();
    expect(q.keywords).toEqual(['ontbijt']);
  });
  it('multi-word translation', () => expect(parseQuery('Which supermarkets sell oat milk?').keywords).toEqual(['haverdrank']));
  it('no added sugar beats low sugar', () => {
    const q = parseQuery('peanut butter without added sugar');
    expect(q.diet).toEqual(['no_added_sugar']);
    expect(q.keywords).toEqual(['pindakaas']);
  });
});

describe('categories', () => {
  it('categorizes by name, compounds and OFF tags', () => {
    expect(categorize('Jonge kaas plakken')).toBe('kaas');
    expect(categorize('Volle melk')).toBe('zuivel');
    expect(categorizeFromOffTags('en:beverages,en:alcoholic-beverages,en:beers')).toBe('alcohol');
    expect(categorizeFromOffTags('en:dairies,en:cheeses')).toBe('kaas');
    expect(categorizeFromOffTags(null)).toBeNull();
  });
  it('maps whole-query category words', () => {
    expect(categoryForQuery(['cheese'])).toBe('kaas');
    expect(categoryForQuery(['jonge', 'kaas'])).toBeNull();
  });
});

describe('ingredientQuery', () => {
  it('strips quantities and units', async () => {
    const { ingredientQuery } = await import('../src/services/recipes.js');
    expect(ingredientQuery('500 g gehakt')).toBe('gehakt');
    expect(ingredientQuery('2 teentjes knoflook, fijngesneden')).toBe('knoflook');
    expect(ingredientQuery('1 blik tomatenblokjes (400 g)')).toBe('tomatenblokjes');
    expect(ingredientQuery('snufje zout')).toBe('zout');
    expect(ingredientQuery('spaghetti')).toBe('spaghetti');
    expect(ingredientQuery('3 el olijfolie')).toBe('olijfolie');
  });
});

describe('neededAmount', () => {
  it('parses weights and volumes at the start of an ingredient line', async () => {
    const { neededAmount } = await import('../src/services/recipes.js');
    expect(neededAmount('500 g gehakt')).toEqual({ value: 500, unit: 'g' });
    expect(neededAmount('1,5 kg aardappelen')).toEqual({ value: 1500, unit: 'g' });
    expect(neededAmount('2 dl room')).toEqual({ value: 200, unit: 'ml' });
    expect(neededAmount('1 ui')).toBeNull();
  });
});

describe('assistant parsing', () => {
  it('cleans conversational questions and splits list requests', async () => {
    const { cleanQuery, listItemsFrom } = await import('../src/services/assistant.js');
    expect(cleanQuery('Waar is halfvolle melk het goedkoopst?')).toBe('halfvolle melk');
    expect(cleanQuery('wat kost een pak hagelslag?')).toBe('hagelslag');
    expect(listItemsFrom('maak een lijst met melk, brood en 2x kaas')).toEqual(['melk', 'brood', '2x kaas']);
    expect(listItemsFrom('make a shopping list with eggs and oat milk')).toEqual(['eggs', 'oat milk']);
  });
});
