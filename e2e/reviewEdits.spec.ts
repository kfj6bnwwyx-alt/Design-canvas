import { expect, test } from '@playwright/test';
import { DeployedSite, editState, pictureIsVisitors, sendPadding, useCanvas, waitsForDeploy } from './deployedSite.ts';

// An edit applied while the screens show a deployed site (SPEC.md, section 6), which can't show a change until it's
// deployed: the edit stays Applied and says what it waits for, and is checked when the page loads again. The same under
// `--review` and without it, each with a canvas of its own in front of a site this file serves and "deploys" by changing
// what it answers. Claude's pictures of such a site are a visitor's: none of the cookies the canvas keeps go with them.

const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE = 5292 + W;
const REVIEWED = 4604 + 4 * W;
const ELSEWHERE = 4624 + 4 * W;

const site = new DeployedSite(SITE);

test.setTimeout(60_000);

test.beforeAll(() => site.listen());
test.afterAll(() => site.close());

for (const [how, port, target] of [
  ['under review', REVIEWED, [`http://localhost:${SITE}`, '--review']],
  // An address of this machine that the canvas doesn't know for one, so it stands for any site elsewhere.
  ['of a site elsewhere, not under review', ELSEWHERE, [`http://0.0.0.0:${SITE}`]],
] as const) {
  test.describe(how, () => {
    useCanvas(site, port, [...target]);

    test('an applied edit waits for a deploy instead of failing, and is verified once the site shows it', async ({
      page,
    }) => {
      await sendPadding(page);
      await expect(editState(page)).toHaveText('Waiting for Claude');
      await waitsForDeploy(page, site);
    });

    test('Claude’s picture of a page is a visitor’s, with none of the cookies the canvas keeps', async ({
      page,
      baseURL,
    }) => {
      await pictureIsVisitors(page, site, baseURL);
    });
  });
}
