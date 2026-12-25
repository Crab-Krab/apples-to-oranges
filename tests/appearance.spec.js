'use strict';

/*
 * 15. Theme and layout.
 *
 * The page is dark unless the light theme was picked here before, whatever
 * the computer's own setting. In the floating layout the controls fade out
 * during playback and come back as soon as anything is touched.
 */

const { test, expect, loadPair, PAGE_URL } = require('./support/app');
const { barcode } = require('./support/clips');

const theme = (page) => page.evaluate(() => document.documentElement.dataset.theme || 'dark');
// The color WebGL draws around the picture, read from the page's corner.
const surround = (page) => page.evaluate(() => window.__t.afterDraw(() => {
  const c = document.getElementById('gl'), gl = c.getContext('webgl2') || c.getContext('webgl');
  const px = new Uint8Array(4);
  gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px[0];
}));

test.describe('on a computer set to light mode', () => {
  test.use({ colorScheme: 'light' });

  test('the page still starts dark, and remembers a switch to light', async ({ page }) => {
    expect(await theme(page)).toBe('dark');
    expect(await surround(page)).toBeLessThan(40);

    await page.click('#themeBtn');
    expect(await theme(page)).toBe('light');
    expect(await surround(page)).toBeGreaterThan(200);
    await expect(page.locator('#themeBtn')).toHaveAttribute('aria-label', 'Switch to dark mode');

    await page.goto(PAGE_URL);
    expect(await theme(page), 'after reopening the page').toBe('light');
    await page.click('#themeBtn');
    expect(await theme(page)).toBe('dark');
  });
});

test('interface colors are neutral grays in both themes', async ({ page }) => {
  // Tinted surroundings change how colors in the video look.
  const tinted = () => page.evaluate(() => {
    const out = [];
    for (const sel of ['body', 'header', 'footer', '#viewer', '.slot', '#swapBtn', '.seg', '#speed']) {
      const style = getComputedStyle(document.querySelector(sel));
      for (const prop of ['backgroundColor', 'color']) {
        const [r, g, b] = style[prop].match(/[\d.]+/g).map(Number);
        if (r !== g || g !== b) out.push(sel + ' ' + prop + ' ' + style[prop]);
      }
    }
    return out;
  });
  expect(await tinted()).toEqual([]);
  await page.click('#themeBtn');
  expect(await tinted()).toEqual([]);
});

test('switching views never resizes the picture area', async ({ page }) => {
  await loadPair(page, barcode['30'].mp4, barcode['30'].webm);
  for (const layout of ['docked', 'floating']) {
    await page.click('#layout-' + layout);
    const heights = [];
    for (const mode of ['sbs', 'wipe', 'diff']) {
      await page.click('#mode-' + mode);
      heights.push((await page.locator('#gl').boundingBox()).height);
    }
    expect(new Set(heights).size, layout + ': ' + heights.join(', ')).toBe(1);
  }
});

test('floating controls fade out during playback and come back', async ({ page }) => {
  await loadPair(page, barcode['30'].mp4, barcode['30'].webm);
  await page.click('#layout-floating');
  const controls = page.locator('#controls');

  // Paused: they stay.
  await page.mouse.move(640, 300);
  await page.waitForTimeout(3000);
  await expect(controls).toBeVisible();

  await page.evaluate(() => window.__a2o.play());
  await expect(controls).toBeHidden({ timeout: 4500 });
  await page.mouse.move(600, 320);
  await expect(controls).toBeVisible();

  // Pausing shows them for good.
  await page.evaluate(() => window.__a2o.pause());
  await expect(controls).toBeVisible();
});

test('no controls overlap or leave the window, at common window widths', async ({ page }) => {
  await loadPair(page, barcode['30'].mp4, barcode['30'].webm);
  const problems = [];
  for (const layout of ['docked', 'floating']) {
    await page.click('#layout-' + layout);
    for (const width of [760, 1024, 1180, 1270, 1280, 1366, 1440, 1536, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      for (const mode of ['wipe', 'diff']) {
        await page.click('#mode-' + mode);
        const found = await page.evaluate(() => {
          const els = [...document.querySelectorAll('header button, header select, #controls button, #controls select, #controls input, #controls .lbl, #controls .readout')]
            .filter((e) => e.getClientRects().length);
          const name = (e) => e.id || e.className || e.textContent;
          const boxes = els.map((e) => ({ e, r: e.getBoundingClientRect() }));
          const out = [];
          for (const { e, r } of boxes) if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push(name(e) + ' leaves the window');
          for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i].r, b = boxes[j].r;
            if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) out.push(name(boxes[i].e) + ' overlaps ' + name(boxes[j].e));
          }
          return out;
        });
        for (const f of found) problems.push(layout + ' ' + width + ' ' + mode + ': ' + f);
      }
    }
  }
  expect(problems).toEqual([]);
});
