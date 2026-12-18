const { test, expect } = require('@playwright/test');

test('PEVcast homepage renders the main controls', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/index.html');

  await expect(page).toHaveTitle('PEVcast');
  await expect(page.getByRole('heading', { name: 'PEVcast' })).toBeVisible();
  await expect(page.locator('#cityTitle')).toContainText('Moon Township, PA');
  await expect(page.locator('#quickSelect')).toBeVisible();
  await expect(page.locator('#cityInput')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Search location' })).toBeVisible();
  await expect(page.locator('#gpsBtn svg')).toBeVisible();
  await expect(page.getByRole('button', { name: /Range:/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chart Compare' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Menu/ })).toBeVisible();

  await page.getByRole('button', { name: /Menu/ }).click();
  await expect(page.locator('#mLocationsSection')).toBeVisible();
  await expect(page.locator('#mLocationsSection details, #mLocationsSection summary')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit Quick List' })).toBeVisible();

  expect(pageErrors).toEqual([]);
});

test('Quick Select refresh removes stale Saved headings above Recent', async ({ page }) => {
  await page.goto('/index.html');
  await page.evaluate(() => {
    writeRecentSearch({ name: 'Recent Test', lat: 1, lon: 2 });
    populateQuickSelectSorted();
    populateQuickSelectSorted();
  });

  await expect(page.locator('#quickSelect optgroup')).toHaveCount(2);
  await expect(page.locator('#quickSelect optgroup').nth(0)).toHaveAttribute('label', 'Recent');
  await expect(page.locator('#quickSelect optgroup').nth(1)).toHaveAttribute('label', 'Saved');
  await expect(page.locator('#quickSelect optgroup[label="Recent"] option')).toHaveText('Recent Test');
});

test('location search opens a focused dialog and returns DC suggestions', async ({ page }) => {
  await page.route('https://geocoding-api.open-meteo.com/**', async (route) => {
    const url = new URL(route.request().url());
    const query = url.searchParams.get('name') || '';
    if (query.toLowerCase().includes('washington') || query.toLowerCase().includes('district')) {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ results: [{
          name: 'Washington',
          admin1: 'District of Columbia',
          country: 'United States',
          latitude: 38.9072,
          longitude: -77.0369,
        }] }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto('/index.html');
  await page.getByRole('button', { name: 'Search location' }).click();

  await expect(page.locator('#locationSearchModal')).toBeVisible();
  await expect(page.locator('#locationSearchInput')).toBeFocused();
  await page.locator('#locationSearchInput').fill('DC');
  await expect(page.locator('.location-search-option-primary').first()).toHaveText('Washington');
  await expect(page.locator('.location-search-option-secondary').first()).toContainText('District of Columbia');
  await expect(page.locator('#locationSearchInput')).toHaveAttribute('aria-expanded', 'true');

  await page.getByRole('button', { name: 'Close location search' }).click();
  await expect(page.locator('#locationSearchModal')).toBeHidden();
});

test('mobile location search uses the available visual viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 });
  await page.goto('/index.html');
  await page.getByRole('button', { name: 'Search location' }).click();

  const layout = await page.evaluate(() => {
    const sheet = document.querySelector('.location-search-sheet').getBoundingClientRect();
    const input = document.querySelector('#locationSearchInput').getBoundingClientRect();
    return { sheetTop: Math.round(sheet.top), sheetHeight: Math.round(sheet.height), inputTop: Math.round(input.top) };
  });

  expect(layout.sheetTop).toBe(0);
  expect(layout.sheetHeight).toBeGreaterThan(700);
  expect(layout.inputTop).toBeGreaterThanOrEqual(12);
});

test('Android back closes open surfaces before requesting app close', async ({ page }) => {
  let closeCalls = 0;
  await page.exposeFunction('__recordPevcastClose', () => { closeCalls += 1; });
  await page.addInitScript(() => {
    window.__pevcastCloseCalls = 0;
    window.close = () => {
      window.__pevcastCloseCalls += 1;
      window.__recordPevcastClose();
    };
  });
  await page.goto('/index.html');

  await page.getByRole('button', { name: /Menu/ }).click();
  await expect(page.locator('#appMenuPanel')).toBeVisible();

  await page.evaluate(() => history.back());
  await expect(page.locator('#appMenuPanel')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__pevcastCloseCalls)).toBe(0);

  await page.evaluate(() => history.back());
  await expect.poll(() => closeCalls).toBe(1);
});

test('Android back on the main chart screen requests app close without prompting', async ({ page }) => {
  let closeCalls = 0;
  let confirmCalls = 0;
  await page.exposeFunction('__recordPevcastClose', () => { closeCalls += 1; });
  await page.exposeFunction('__recordPevcastConfirm', () => { confirmCalls += 1; });
  await page.addInitScript(() => {
    window.__pevcastCloseCalls = 0;
    window.__pevcastConfirmCalls = 0;
    window.close = () => {
      window.__pevcastCloseCalls += 1;
      window.__recordPevcastClose();
    };
    window.confirm = () => {
      window.__pevcastConfirmCalls += 1;
      window.__recordPevcastConfirm();
      return false;
    };
  });
  await page.goto('/index.html');
  await expect(page.locator('#cityTitle')).toContainText('Moon Township, PA');
  await expect.poll(() => page.evaluate(() => history.state?.pevcastBackGuard === true)).toBe(true);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#pevcast-main');

  await page.evaluate(() => history.back());
  await expect.poll(() => closeCalls).toBe(1);
  expect(confirmCalls).toBe(0);
});

test('Android back after using Range requests app close without prompting', async ({ page }) => {
  let closeCalls = 0;
  let confirmCalls = 0;
  await page.exposeFunction('__recordPevcastClose', () => { closeCalls += 1; });
  await page.exposeFunction('__recordPevcastConfirm', () => { confirmCalls += 1; });
  await page.addInitScript(() => {
    window.__pevcastCloseCalls = 0;
    window.__pevcastConfirmCalls = 0;
    window.close = () => {
      window.__pevcastCloseCalls += 1;
      window.__recordPevcastClose();
    };
    window.confirm = () => {
      window.__pevcastConfirmCalls += 1;
      window.__recordPevcastConfirm();
      return false;
    };
  });
  await page.goto('/index.html');
  await expect(page.locator('#cityTitle')).toContainText('Moon Township, PA');
  await expect.poll(() => page.evaluate(() => history.state?.pevcastBackGuard === true)).toBe(true);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#pevcast-main');

  await page.getByRole('button', { name: /Range:/ }).click();
  await page.evaluate(() => history.back());
  await expect.poll(() => closeCalls).toBe(1);
  expect(confirmCalls).toBe(0);
});

test('visible-hours scrolling keeps both y axes visible', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('#stickyYAxisLeftCanvas')).toBeVisible();
  await expect(page.locator('#stickyYAxisRightCanvas')).toBeVisible();

  await page.locator('#mainScrollScale').evaluate((slider) => {
    slider.value = slider.min;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });

  await expect.poll(async () => page.locator('#chartScroll').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);

  const before = await page.evaluate(() => {
    const left = document.getElementById('stickyYAxisLeftCanvas').getBoundingClientRect();
    const right = document.getElementById('stickyYAxisRightCanvas').getBoundingClientRect();
    return { leftX: Math.round(left.left), rightX: Math.round(right.right) };
  });

  await page.locator('#chartScroll').evaluate((el) => { el.scrollLeft = el.scrollWidth; });

  const after = await page.evaluate(() => {
    const left = document.getElementById('stickyYAxisLeftCanvas').getBoundingClientRect();
    const right = document.getElementById('stickyYAxisRightCanvas').getBoundingClientRect();
    return { leftX: Math.round(left.left), rightX: Math.round(right.right) };
  });

  expect(after).toEqual(before);
});

test('visible-hours selection survives a viewport resize', async ({ page }) => {
  await page.goto('/index.html');
  const slider = page.locator('#mainScrollScale');
  await expect(slider).toBeVisible();
  await expect.poll(async () => slider.evaluate((element) => Number(element.dataset.visibleHoursTotal) > 0)).toBe(true);

  await slider.evaluate((element) => {
    element.value = element.min;
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const selectedStop = await slider.inputValue();

  await page.setViewportSize({ width: 960, height: 760 });

  await expect(slider).toHaveValue(selectedStop);
  await expect.poll(async () => page.locator('#chartScroll').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

test('GPS resolving overlay can be canceled back to the last location', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('#cityTitle')).toContainText('Moon Township, PA');
  await expect(page.locator('#rangeToggle')).toContainText('24h');

  const dialogs = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });

  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = () => {};
  });

  await page.getByRole('button', { name: 'Use device location' }).click();
  await expect(page.locator('#locationLoadingOverlay')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();

  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#locationLoadingOverlay')).toBeHidden();
  await expect(page.locator('#cityTitle')).toContainText('Moon Township, PA');
  expect(dialogs).toEqual([]);
});

test('startup does not request fresh geolocation without a user gesture', async ({ page }) => {
  let geolocationCalls = 0;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: () => { window.__geolocationCalls = (window.__geolocationCalls || 0) + 1; },
      },
    });
    window.__geolocationCalls = 0;
  });

  await page.goto('/index.html');
  await expect(page.locator('#cityTitle')).toContainText('Moon Township, PA');
  geolocationCalls = await page.evaluate(() => window.__geolocationCalls);
  expect(geolocationCalls).toBe(0);
});

test('mobile quick select keeps Use GPS beside it at content width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 });
  await page.goto('/index.html');

  const layout = await page.evaluate(() => {
    const quick = document.getElementById('quickSelect').getBoundingClientRect();
    const gps = document.getElementById('gpsBtn').getBoundingClientRect();
    return {
      sameRow: Math.abs(quick.top - gps.top) < 3,
      gpsRightOfQuick: gps.left > quick.right,
      gpsWidth: Math.round(gps.width),
    };
  });

  expect(layout.sameRow).toBe(true);
  expect(layout.gpsRightOfQuick).toBe(true);
  expect(layout.gpsWidth).toBeLessThan(110);
});

test('menu cycles chart between three heights', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('#cityTitle')).toContainText('Moon Township, PA');
  await page.getByRole('button', { name: /Menu/ }).click();
  const heightButton = page.getByRole('button', { name: /Chart Height:/ });
  await expect(heightButton).toHaveText('Chart Height: Tall');

  const initialTall = await page.locator('.chart-container').evaluate((el) => Math.round(el.getBoundingClientRect().height));
  await heightButton.click();
  await expect(heightButton).toHaveText('Chart Height: Short');
  const short = await page.locator('.chart-container').evaluate((el) => Math.round(el.getBoundingClientRect().height));

  await heightButton.click();
  await expect(heightButton).toHaveText('Chart Height: Medium');
  const medium = await page.locator('.chart-container').evaluate((el) => Math.round(el.getBoundingClientRect().height));

  await heightButton.click();
  await expect(heightButton).toHaveText('Chart Height: Tall');
  const tallAgain = await page.locator('.chart-container').evaluate((el) => Math.round(el.getBoundingClientRect().height));

  expect(short).toBeLessThan(medium);
  expect(medium).toBeLessThan(tallAgain);
  expect(tallAgain).toBeGreaterThanOrEqual(initialTall);
});

test('location tools stay grouped and aligned on wide and mobile layouts', async ({ page }) => {
  for (const viewport of [{ width: 1280, height: 760 }, { width: 390, height: 860 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/index.html');

    const layout = await page.evaluate(() => {
      const ids = ['quickSelect', 'gpsBtn', 'locationSearchBtn', 'radarBtn'];
      const rects = Object.fromEntries(ids.map((id) => {
        const rect = document.getElementById(id).getBoundingClientRect();
        return [id, { top: Math.round(rect.top), height: Math.round(rect.height) }];
      }));
      return {
        rects,
        sameLocationToolsParent: document.getElementById('locationSearchBtn').parentElement === document.getElementById('radarBtn').parentElement,
        maximizeButtonCount: document.querySelectorAll('#chartMaxBtn').length,
      };
    });

    expect(layout.sameLocationToolsParent).toBe(true);
    expect(layout.maximizeButtonCount).toBe(0);
    expect(layout.rects.locationSearchBtn.height).toBe(34);
    expect(layout.rects.radarBtn.height).toBe(34);
    expect(layout.rects.locationSearchBtn.top).toBe(layout.rects.radarBtn.top);
    expect(layout.rects.quickSelect.height).toBe(34);
    expect(layout.rects.gpsBtn.height).toBe(34);
  }
});

test('snapshot dialog offers a persistent legend and adds it to the image', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('#cityTitle')).toContainText('Moon Township, PA');
  await page.waitForFunction(() => document.getElementById('weatherChart')?.height > 200);

  await page.getByRole('button', { name: 'Save Snapshot' }).click();
  const legend = page.locator('#snapshotShowLegend');
  await expect(legend).not.toBeChecked();
  await legend.check();
  await page.locator('#snapshotCancelBtn').click();

  await page.getByRole('button', { name: 'Save Snapshot' }).click();
  await expect(page.locator('#snapshotShowLegend')).toBeChecked();
  await page.locator('#snapshotCancelBtn').click();

  const dimensions = await page.evaluate(async () => {
    const captured = [];
    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      captured.push({ width: this.width, height: this.height });
      callback(new Blob(['snapshot'], { type: args[0] || 'image/png' }));
    };
    try {
      await window.buildChartSnapshotBlob('all', false);
      await window.buildChartSnapshotBlob('all', true);
    } finally {
      HTMLCanvasElement.prototype.toBlob = originalToBlob;
    }
    return captured.slice(-2);
  });

  expect(dimensions).toHaveLength(2);
  expect(dimensions[1].height).toBeGreaterThan(dimensions[0].height);
});

test('header controls never overlap and the menu panel fits at narrow and wide widths', async ({ page }) => {
  for (const width of [320, 360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/index.html');
    await expect(page.locator('#cityTitle')).toContainText('Moon Township, PA');

    const layout = await page.evaluate(() => {
      const ids = ['appTitle', 'rangeToggle', 'appMenuBtn', 'quickSelect', 'gpsBtn', 'locationSearchBtn', 'radarBtn'];
      const rects = ids.map((id) => {
        const r = document.getElementById(id).getBoundingClientRect();
        return { id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
      });
      const overlaps = [];
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i], b = rects[j];
          const hit = a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
          if (hit) overlaps.push(a.id + ' x ' + b.id);
        }
      }
      const header = document.querySelector('.app-header').getBoundingClientRect();
      return {
        overlaps,
        offscreen: rects.filter((r) => r.left < -0.5 || r.right > window.innerWidth + 0.5).map((r) => r.id),
        noHorizontalScroll: document.documentElement.scrollWidth <= window.innerWidth,
        btnContainerPosition: getComputedStyle(document.getElementById('btnContainer')).position,
        actionsInsideHeader: ['appMenuBtn'].every((id) => {
          const r = document.getElementById(id).getBoundingClientRect();
          return r.top >= header.top - 0.5 && r.bottom <= header.bottom + 0.5;
        }),
      };
    });

    expect(layout.overlaps, `overlaps at ${width}px`).toEqual([]);
    expect(layout.offscreen, `offscreen at ${width}px`).toEqual([]);
    expect(layout.noHorizontalScroll, `horizontal scroll at ${width}px`).toBe(true);
    expect(layout.btnContainerPosition).not.toBe('fixed');
    expect(layout.actionsInsideHeader).toBe(true);
    const menuBox = await page.locator('#appMenuBtn').boundingBox();
    expect(menuBox.y, `menu top at ${width}px`).toBeLessThan(20);
    expect(width - (menuBox.x + menuBox.width), `menu right gap at ${width}px`).toBeLessThan(24);

    await page.getByRole('button', { name: /Menu/ }).click();
    const panel = page.locator('#appMenuPanel');
    await expect(panel).toBeVisible();
    const fit = await panel.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, vw: window.innerWidth, vh: window.innerHeight };
    });
    expect(fit.top).toBeGreaterThanOrEqual(0);
    expect(fit.bottom).toBeLessThanOrEqual(fit.vh + 0.5);
    expect(fit.left).toBeGreaterThanOrEqual(-0.5);
    expect(fit.right).toBeLessThanOrEqual(fit.vw + 0.5);

    await page.getByRole('button', { name: 'Close menu' }).click();
    await expect(panel).toBeHidden();

    await page.getByRole('button', { name: /Menu/ }).click();
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  }
});

test('Compare Model Data highlights the chart-selected time, centers it, and highlights clicked rows', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto('/index.html');
  await expect(page.locator('#cityTitle')).toContainText('Moon Township, PA');

  const selectedTime = await page.evaluate(() => {
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
    const start = new Date(); start.setMinutes(0, 0, 0); start.setHours(start.getHours() - 1);
    const times = Array.from({ length: 73 }, (_, i) => fmt(new Date(start.getTime() + i * 3600000)));
    window.fetchModelComparisonLive = async () => {
      const hourly = { time: times };
      WEATHER_MODEL_COMPARISON_OPTIONS.forEach((m) => {
        hourly[`temperature_2m_${m.value}`] = times.map((_, i) => 5 + (i % 10));
        hourly[`precipitation_${m.value}`] = times.map((_, i) => (i % 7 === 0 ? 1.5 : 0));
      });
      return { hourly };
    };
    lastClickedTime = times[40];
    return times[40];
  });
  expect(selectedTime).toBeTruthy();

  await page.getByRole('button', { name: /Menu/ }).click();
  await expect(page.getByRole('button', { name: 'Compare Model Data', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Compare Model Data', exact: true }).click();

  const selected = page.locator('#compareTable tr.cmp-selected');
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveAttribute('data-row', '40');

  await expect.poll(async () => page.evaluate(() => {
    const wrap = document.getElementById('compareTableWrap');
    const row = document.querySelector('#compareTable tr.cmp-selected').getBoundingClientRect();
    const box = wrap.getBoundingClientRect();
    const headBottom = document.querySelector('#compareTable tr:nth-child(2) th').getBoundingClientRect().bottom;
    return Math.abs((row.top + row.height / 2) - (headBottom + (box.top + wrap.clientHeight - headBottom) / 2)) < 24;
  })).toBe(true);

  await page.locator('#compareTableWrap').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const pinned = await page.evaluate(() => {
    const box = document.getElementById('compareTableWrap').getBoundingClientRect();
    const top = (sel) => document.querySelector(sel).getBoundingClientRect().top - box.top;
    return { model: top('#compareTable tr:nth-child(1) th:nth-child(2)'), sub: top('#compareTable tr:nth-child(2) th') };
  });
  expect(pinned.model).toBeLessThan(2);
  expect(pinned.sub).toBeGreaterThan(10);
  expect(pinned.sub).toBeLessThan(60);

  await page.locator('#compareTable tr[data-row="45"]').click();
  await expect(page.locator('#compareTable tr.cmp-selected')).toHaveCount(1);
  await expect(page.locator('#compareTable tr[data-row="45"]')).toHaveClass(/cmp-selected/);
});
