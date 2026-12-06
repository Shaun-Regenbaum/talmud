export default async ({ page, shot }) => {
  await page.goto('http://127.0.0.1:50958/?lang=en');
  await page.locator('.geomap-traj-stop').first().waitFor();
  let checks = 0;
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (let i = 0; i < 3; i++) {
      await page.locator('.geomap-traj-stop').nth(i).locator('circle').click();
      const overlaps = await page
        .locator('.geomap-svg')
        .first()
        .evaluate((svg) => {
          const labels = [...svg.querySelectorAll('.geomap-traj-label')];
          const dots = [...svg.querySelectorAll('.geomap-traj-badge')];
          return labels.flatMap((l) => {
            const a = l.getBoundingClientRect();
            return dots
              .filter((d) => {
                const b = d.getBoundingClientRect();
                return (
                  a.left < b.right + 2 &&
                  a.right > b.left - 2 &&
                  a.top < b.bottom + 2 &&
                  a.bottom > b.top - 2
                );
              })
              .map((d) => ({ label: l.textContent, dot: d.getAttribute('cx') }));
          });
        });
      if (overlaps.length) throw Error(JSON.stringify({ width, overlaps }));
      checks++;
    }
    await page.locator('.geomap-traj-stop').first().locator('circle').click();
    await page.locator('[data-section=places]').scrollIntoViewIfNeeded();
    await shot('labels-' + width);
  }
  await page.getByRole('button', { name: 'Expand map', exact: true }).click();
  await page.getByRole('dialog').locator('.geomap-traj-stop').first().locator('circle').click();
  await shot('expanded-map');
  return { collisionChecks: checks, widths: [1440, 390, 320], expanded: true };
};
