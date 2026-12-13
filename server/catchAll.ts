/**
 * Whether the app answers a path nothing could serve as it would a real page, as a single-page app's dev server does
 * by handing back its index for every path, or an app that redirects every unknown path. Then "the app serves this
 * page" says nothing about whether the page exists. It asks the app and nobody else, and only for a path no route
 * would use.
 */
export async function answersEveryPath(target: URL): Promise<boolean> {
  try {
    const probe = new URL(`/__canvas-probe-${Math.random().toString(36).slice(2, 10)}`, target);
    if (probe.origin !== target.origin) return false;
    // What counts as an answer is what `pageServed` counts: a redirect too (an app that sends every unknown path to
    // its sign-in page passes any page just the same). It's followed nowhere, as that could leave the app.
    const res = await fetch(probe, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
    await res.body?.cancel();
    return res.status < 400;
  } catch {
    return false;
  }
}
