import { expect, test } from '@playwright/test';

// The core MVP journey from the brief: search → details → compare → alternatives → list → optimize → language.
test('search, open product, compare prices, see alternatives, add to list, optimize', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Wat heb je nodig?' })).toBeVisible();
  await page.getByRole('searchbox').fill('halfvolle melk');
  await page.getByRole('searchbox').press('Enter');
  const first = page.locator('.product-card').first();
  await expect(first).toBeVisible();
  await expect(first.locator('.price')).toContainText('€');

  // Product with several stores
  await page.goto('/?q=heinz%20tomato%20ketchup');
  await page.locator('.product-card .product-link').first().click();
  await expect(page.getByRole('heading', { name: 'Dit product per winkel' })).toBeVisible();
  await expect(page.locator('table.offers tr').first()).toContainText('€');
  await expect(page.getByText(/gezien op/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Alternatieven' })).toBeVisible();
  await expect(page.locator('.alt').first()).toBeVisible();

  // Add to a new list
  await page.getByRole('button', { name: /Op lijstje/ }).click();
  await page.getByRole('dialog').getByPlaceholder(/Naam/).fill('E2E lijstje');
  await page.getByRole('dialog').getByRole('button', { name: 'Maken' }).click();
  await expect(page.getByRole('status')).toContainText('Toegevoegd');

  // Second product via free-text add
  await page.getByRole('link', { name: /Lijstjes/ }).click();
  await page.getByRole('link', { name: /E2E lijstje/ }).first().click();
  await page.getByPlaceholder(/Iets toevoegen/).fill('pindakaas');
  await page.getByRole('button', { name: 'Toevoegen' }).click();
  await expect(page.locator('.list-items li')).toHaveCount(2);

  await page.getByRole('button', { name: /Waar is het goedkoopst/ }).click();
  await expect(page.getByRole('heading', { name: 'Totaal per winkel' })).toBeVisible();
  await expect(page.locator('.advice')).not.toBeEmpty();
});

test('switch to English', async ({ page }) => {
  await page.goto('/more');
  await page.getByRole('radio', { name: 'English' }).click();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'What do you need?' })).toBeVisible();
  await page.getByRole('searchbox').fill('oat milk');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByText('oat milk → haverdrank')).toBeVisible();
  await expect(page.locator('.product-card').first()).toBeVisible();
});

test('manual barcode lookup', async ({ page, request }) => {
  // pick a barcode that is linked to a priced product
  const res = await request.get('/api/search?q=heinz%20tomato%20ketchup&limit=20');
  const items = (await res.json()).items as { id: number }[];
  let code: string | null = null;
  for (const it of items) {
    const d = await (await request.get(`/api/products/${it.id}`)).json();
    if (d.facts?.code) { code = d.facts.code; break; }
  }
  test.skip(!code, 'no linked barcode found');
  await page.goto('/scan');
  await page.getByRole('textbox').fill(code!);
  await page.getByRole('button', { name: 'Zoeken' }).click();
  await expect(page).toHaveURL(/\/p\/\d+|\/scan/);
});

test('store map: add branch, draw zone, report location, route', async ({ page }) => {
  await page.goto('/stores');
  await page.getByRole('button', { name: /Filiaal toevoegen/ }).click();
  await page.getByPlaceholder(/Naam \(bijv/).fill('AH Teststraat');
  await page.getByPlaceholder('Plaats').last().fill('Utrecht');
  await page.getByRole('button', { name: 'Opslaan' }).click();
  await expect(page.locator('h1')).toContainText('AH Teststraat');
  await page.getByRole('button', { name: /Gangen en afdelingen/ }).click();
  const map = page.locator('svg.store-map');
  const box = (await map.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.6, { steps: 4 });
  await page.mouse.up();
  await page.getByPlaceholder(/Gang 4/).fill('Gang 3');
  await page.getByRole('button', { name: 'Opslaan' }).click();
  await expect(map.locator('text', { hasText: 'Gang 3' })).toBeVisible();

  // report a product location from the product page
  await page.goto('/?q=pindakaas');
  await page.locator('.product-card .product-link').first().click();
  await page.getByRole('button', { name: /Locatie doorgeven/ }).click();
  await page.getByRole('combobox', { name: 'Gangen en afdelingen' }).selectOption({ label: 'Gang 3' });
  await page.getByRole('button', { name: 'Opslaan' }).click();
  await expect(page.locator('.loc').first()).toContainText('Gang 3');
});

test('side-by-side compare from alternatives', async ({ page }) => {
  await page.goto('/?q=heinz%20tomato%20ketchup');
  await page.locator('.product-card .product-link').first().click();
  await page.getByRole('link', { name: /Vergelijk/ }).click();
  await expect(page.locator('.cmp-head')).toHaveCount(3);
  await expect(page.locator('.compare .price').first()).toContainText('€');
});

test('browse a category from the home page', async ({ page }) => {
  await page.goto('/');
  await page.locator('.categories .chip').first().click();
  await expect(page.locator('.results .card, .results a').first()).toBeVisible();
  await expect(page).toHaveURL(/cat=/);
});

test('recipe: write it, see cost per store, add to a list', async ({ page }) => {
  await page.goto('/recipes/new');
  await page.getByLabel(/Naam|Name/).fill('Pasta test');
  await page.locator('textarea').first().fill('500 g rundergehakt\n1 ui\n400 g spaghetti');
  await page.getByRole('button', { name: /Opslaan|Save/ }).click();
  await expect(page.locator('h1')).toHaveText('Pasta test');
  await expect(page.locator('.table tbody tr').first()).toBeVisible();
  await expect(page.locator('.card .row-between').first()).toBeVisible();
  await page.getByRole('button', { name: /Toevoegen|Add/ }).click();
  await expect(page).toHaveURL(/\/lists\//);
  await expect(page.getByText(/rundergehakt/i).first()).toBeVisible();
});

test('find supermarkets near me', async ({ browser }) => {
  const ctx = await browser.newContext({ geolocation: { latitude: 52.3676, longitude: 4.9041 }, permissions: ['geolocation'], locale: 'nl-NL' });
  const page = await ctx.newPage();
  await page.goto('/stores');
  await page.getByRole('button', { name: /Bij mij|Near me/ }).click();
  const first = page.locator('.stack .card').first();
  await expect(first).toContainText(/\d+ m|km/);
  await expect(first).toContainText('Amsterdam');
  await ctx.close();
});

test('home shows real price drops with old and new price', async ({ page }) => {
  await page.goto('/');
  const drop = page.locator('.card.drop').first();
  await expect(drop).toBeVisible();
  await expect(drop.locator('s')).toBeVisible();
  await drop.click();
  await expect(page).toHaveURL(/\/p\/\d+/);
});

test('optimizer: only supermarkets near me', async ({ browser }) => {
  const ctx = await browser.newContext({ geolocation: { latitude: 52.0907, longitude: 5.1214 }, permissions: ['geolocation'], locale: 'nl-NL' });
  const page = await ctx.newPage();
  await page.goto('/lists');
  await page.getByPlaceholder(/Naam/).fill('Dichtbij');
  await page.getByRole('button', { name: 'Maken' }).click();
  await page.getByPlaceholder(/Iets toevoegen/).fill('pindakaas');
  await page.getByRole('button', { name: 'Toevoegen' }).click();
  await page.getByRole('button', { name: /Waar is het goedkoopst/ }).click();
  await page.getByRole('button', { name: /bij mij/ }).click();
  await expect(page.getByText(/Binnen 3 km/)).toBeVisible();
  await expect(page.locator('.chip.on').first()).toBeVisible();
  await ctx.close();
});

test('ticking items off works offline and syncs later', async ({ page, context }) => {
  await page.goto('/lists');
  await page.getByPlaceholder(/Naam/).fill('Offline');
  await page.getByRole('button', { name: 'Maken' }).click();
  await page.getByPlaceholder(/Iets toevoegen/).fill('pindakaas');
  await page.getByRole('button', { name: 'Toevoegen' }).click();
  await expect(page.locator('.list-items li')).toHaveCount(1);
  const url = page.url();
  await context.setOffline(true);
  await page.locator('.list-items li input[type=checkbox]').first().click();
  await expect(page.getByText(/Geen verbinding/)).toBeVisible();
  await expect(page.locator('.list-items li').first()).toHaveClass(/checked/);
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText(/Geen verbinding/)).toBeHidden();
  await page.goto(url);
  await expect(page.locator('.list-items li').first()).toHaveClass(/checked/);
});

test('week menu: two recipes on one list', async ({ page }) => {
  for (const [name, ing] of [['Maandag', '400 g spaghetti\n1 blik tomatenblokjes'], ['Dinsdag', 'pindakaas\nhalfvolle melk']]) {
    await page.goto('/recipes/new');
    await page.getByLabel(/Naam|Name/).fill(name);
    await page.locator('textarea').first().fill(ing);
    await page.getByRole('button', { name: /Opslaan|Save/ }).click();
    await expect(page.locator('h1')).toHaveText(name);
  }
  await page.goto('/recipes');
  await page.getByRole('checkbox', { name: /Maandag/ }).check();
  await page.getByRole('checkbox', { name: /Dinsdag/ }).check();
  await page.getByRole('button', { name: /2 recepten|2 recipes/ }).click();
  await expect(page).toHaveURL(/\/lists\//);
  await expect(page.locator('.list-items li')).toHaveCount(4);
});
