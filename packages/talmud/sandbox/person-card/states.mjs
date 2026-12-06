export default async ({ page, shot }) => {
  await page.goto('http://127.0.0.1:50958/?lang=en');
  await page.locator('.geomap-traj-stop').first().waitFor();
  await page.locator('.geomap-traj-stop').nth(2).click();
  if (
    !(await page
      .locator('.geomap-traj-stop')
      .nth(2)
      .evaluate((el) => el.classList.contains('active')))
  )
    throw Error('map selection');
  await page.getByRole('button', { name: 'Expand map', exact: true }).click();
  await page.getByRole('dialog', { name: 'Map', exact: true }).waitFor();
  await shot('expanded-real-map');
  await page.getByRole('button', { name: 'Close map', exact: true }).click();
  await page.getByLabel('Connected people', { exact: true }).focus();
  await page.getByLabel('Connected people', { exact: true }).press('End');
  if ((await page.locator('.checked-connection').count()) !== 30) throw Error('max30');
  await page.getByLabel('Connected people', { exact: true }).press('Home');
  await page.getByText('No connections are currently recorded.', { exact: true }).waitFor();
  for (const field of ['Era', 'Biography', 'Connections', 'Places']) {
    await page.getByLabel(field, { exact: true }).selectOption('loading');
    await page
      .locator(
        `[data-section=${field === 'Biography' ? 'biography' : field.toLowerCase()}] [role=status]`,
      )
      .waitFor();
    await page.getByLabel(field, { exact: true }).selectOption('error');
    await page
      .locator(
        `[data-section=${field === 'Biography' ? 'biography' : field.toLowerCase()}] [role=alert]`,
      )
      .waitFor();
  }
  await page.getByRole('button', { name: 'Missing information', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 844 });
  await page.locator('.preview').scrollIntoViewIfNeeded();
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
    throw Error('320overflow');
  await shot('empty-card-320');
  return {
    mapSelection: true,
    mapExpansion: true,
    people0to30: true,
    allFourLoadingAndErrorStates: true,
    phone320: true,
  };
};
