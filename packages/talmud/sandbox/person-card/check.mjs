export default async ({ page, shot }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto('http://127.0.0.1:50958/?lang=en');
  await page.locator('[data-section=connections] button[aria-expanded]').first().click();
  await page.locator('.partner-evidence summary').click();
  await page.getByLabel('Biography', { exact: true }).selectOption('error');
  const b = page.locator('[data-section=biography] button');
  const sizes = await b.evaluate((x) => ({
    icon: getComputedStyle(x).fontSize,
    text: getComputedStyle(x.parentElement).fontSize,
    width: x.getBoundingClientRect().width,
  }));
  if (sizes.icon !== sizes.text || sizes.width > 16) throw Error(JSON.stringify(sizes));
  await shot('dense-evidence-inline-retry');
  await b.click();
  await page.locator('[data-section=places]').scrollIntoViewIfNeeded();
  if (await page.locator('.journey-controls,.journey-stops').count()) throw Error('old controls');
  await page.locator('.geomap-traj-stop').nth(1).click();
  await page.locator('.geomap-annotation').getByText('2. Naresh', { exact: true }).waitFor();
  await shot('annotation-on-map');
  await page.getByRole('button', { name: 'Expand map', exact: true }).click();
  await page
    .getByRole('dialog')
    .locator('.geomap-annotation')
    .getByText('2. Naresh', { exact: true })
    .waitFor();
  await page.getByRole('button', { name: 'Close map', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 844 });
  await page.locator('[data-section=places]').scrollIntoViewIfNeeded();
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
    throw Error('overflow');
  await shot('map-phone');
  if (errors.length) throw Error(errors.join('\n'));
  return {
    retrySameTextSize: sizes,
    denseEvidence: true,
    mapAnnotation: true,
    selectPlace: true,
    expandedAnnotation: true,
    noOldControls: true,
    phone320: true,
  };
};
