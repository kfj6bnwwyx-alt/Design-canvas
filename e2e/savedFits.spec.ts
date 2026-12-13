import { expect, test } from '@playwright/test';
import { clearBoardBeforeEach } from './helpers.ts';

clearBoardBeforeEach();

// What a screen's page measured is kept in the project (.canvas/fits.json), so a new browser starts with it and a
// published board draws the screen as tall as it was here (src/shell/useSavedFits.ts, server/fitsFile.ts).

const LAPTOP_HEIGHT = 800;

const projectFits = (request: import('@playwright/test').APIRequestContext) =>
  request.get('/__canvas/api/fits').then((r) => r.json());

test('the measured height of a screen’s page is saved in the project, and leaves with the board', async ({
  page,
  request,
}) => {
  await request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_modal', path: '/modal.html', device: 'Laptop', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  const height = () => page.locator('.device').evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  await expect.poll(height).toBeLessThan(LAPTOP_HEIGHT / 2);
  const measured = await height();
  await expect
    .poll(async () => (await projectFits(request))?.fits?.f_modal, { timeout: 10_000 })
    .toEqual({ path: '/modal.html', height: measured });
  expect((await projectFits(request)).version).toBe(1);

  // Deleting the board takes the measurements of its screens with it.
  await request.delete('/__canvas/api/board/saved');
  expect(await projectFits(request)).toBeNull();
});

test('a browser with nothing measured reads the project’s heights, and the file follows what it then measures', async ({
  page,
  request,
}) => {
  await request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_old', path: '/grows.html', device: 'Mobile', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  // Another browser measured the page: a saved height that is nothing like what its page is now.
  await request.put('/__canvas/api/fits', {
    data: { version: 1, fits: { f_old: { path: '/grows.html', height: 1234 } } },
  });
  const asked = page.waitForResponse((r) => r.url().endsWith('/__canvas/api/fits') && r.request().method() === 'GET');
  await page.addInitScript(() => localStorage.clear());
  await page.goto('/__canvas/');
  await asked;
  // The page then measures itself, which replaces it (grows.html grows by itself), and what is kept follows.
  await expect.poll(async () => (await projectFits(request))?.fits?.f_old?.height, { timeout: 20_000 }).not.toBe(1234);
});
