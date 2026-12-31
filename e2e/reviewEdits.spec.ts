import fs from 'node:fs/promises';
import path from 'node:path';
import {
  askTool,
  DeployedSite,
  editState,
  pictureIsVisitors,
  sendPadding,
  useCanvas,
  waitsForDeploy,
} from './deployedSite.ts';
import { inspectorStarted, screenSettled } from './helpers.ts';
import { expect, test } from './test.ts';

// An edit applied while the screens show a deployed site (SPEC.md, section 6), which can't show a change until it's
// deployed: the edit stays Applied and says what it waits for, and is checked when the page loads again. The same under
// `--review` and without it, each with a canvas of its own in front of a site this file serves and "deploys" by changing
// what it answers. Claude's pictures of such a site are a visitor's: none of the cookies the canvas keeps go with them.

const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE = 5292 + W;
const REVIEWED = 4604 + 4 * W;
const ELSEWHERE = 4624 + 4 * W;

const site = new DeployedSite(SITE);

/** A comment as a canvas saved it before it kept what the project named. */
const oldComments = {
  version: 1,
  threads: {
    t_old_01: {
      id: 't_old_01',
      anchor: {
        kind: 'element',
        page: '/people',
        selector: 'tr > td.who:nth-of-type(1)',
        text: 'zqcoldcomment',
        html: '<td class="who">zqcoldcomment</td>',
        offset: { x: 0.5, y: 0.5 },
      },
      resolved: false,
      createdAt: '2026-11-01T10:00:00.000Z',
      messages: [
        {
          id: 'm_old_01',
          author: { kind: 'person', name: 'A' },
          body: 'Who is this?',
          createdAt: '2026-11-01T10:00:00.000Z',
        },
      ],
    },
  },
};

test.setTimeout(60_000);

test.beforeAll(() => site.listen());
test.afterAll(() => site.close());

for (const [how, port, target] of [
  ['under review', REVIEWED, [`http://localhost:${SITE}`, '--review']],
  // An address of this machine that the canvas doesn't know for one, so it stands for any site elsewhere.
  ['of a site elsewhere, not under review', ELSEWHERE, [`http://0.0.0.0:${SITE}`]],
] as const) {
  test.describe(how, () => {
    let project = '';
    useCanvas(site, port, [...target], async (dir) => {
      project = dir;
      await fs.mkdir(path.join(dir, '.canvas'));
      const selectors = ['.is-secret', '[data-pii]', 'section > .acct:not(.open)', 'td.who'];
      await fs.writeFile(path.join(dir, '.canvas', 'private.json'), JSON.stringify({ selectors }));
      await fs.writeFile(path.join(dir, '.canvas', 'comments.json'), JSON.stringify(oldComments));
    });

    test('an applied edit waits for a deploy instead of failing, and is verified once the site shows it', async ({
      page,
    }) => {
      await sendPadding(page);
      await expect(editState(page)).toHaveText('Waiting for Claude');
      await waitsForDeploy(page, site);
    });

    test('what the project names is left out of what is picked on its pages, though no snapshots are kept of them', async ({
      page,
      baseURL,
      request,
    }) => {
      await request.post('/__canvas/api/board/saved', {
        data: {
          version: 2,
          frames: [{ id: 'p0', path: '/people', device: 'Laptop', x: 0, y: 0 }],
          notes: [],
          connectors: [],
          force: true,
        },
      });
      await page.goto('/__canvas/');
      await inspectorStarted(page, 0);
      await screenSettled(page, 0);
      const people = page.locator('.device iframe').first().contentFrame();
      for (const [spot, name] of [
        ['[data-pii]', 'p'],
        ['.is-secret', 'h1.is-secret'],
        ['#plain', 'p'],
      ]) {
        await people.locator(spot).click();
        await expect(page.locator('.sel-name')).toHaveText(name);
        const top = page.locator('.field[title^="padding-top"] input');
        await top.fill('14');
        await top.press('Enter');
      }
      await page.getByRole('button', { name: /^Send 3 edits to Claude$/ }).click();
      await expect(editState(page)).toHaveCount(3);
      const given = JSON.stringify(await askTool(baseURL, 'get_pending_edits'));
      expect(given).toContain('padding-top');
      expect(given).toContain('█');
      // What the page shows of the rest is said, since its page knew the project's list when it was picked.
      expect(given).toContain('Everyone');
      expect(given).not.toMatch(/zqc/);
      for (const file of ['edits.json', 'tracked-edits.json'])
        await expect(async () => {
          const text = await fs.readFile(path.join(project, '.canvas', file), 'utf8');
          expect(text).toContain('padding-top');
          expect(text).not.toMatch(/zqc/);
        }).toPass();
    });

    test('a comment left before the project named what to leave out is given to Claude in blocks', async ({
      baseURL,
    }) => {
      const given = JSON.stringify(await askTool(baseURL, 'list_comments'));
      expect(given).toContain('Who is this?');
      expect(given).toContain('td.who');
      expect(given).toContain('█');
      expect(given).not.toMatch(/zqc/);
    });

    test('Claude’s picture of a page is a visitor’s, with none of the cookies the canvas keeps', async ({
      page,
      baseURL,
    }) => {
      await pictureIsVisitors(page, site, baseURL);
    });
  });
}
