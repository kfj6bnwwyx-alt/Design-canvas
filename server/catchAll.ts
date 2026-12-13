/**
 * Whether the app answers a path nothing could serve with a success, as a single-page app's dev server does by handing
 * back its index for every path. Then "the app serves this page" says nothing about whether the page exists. It asks
 * the app and nobody else, and only for a path no route would use.
 */
export async function answersEveryPath(target: URL): Promise<boolean> {
  try {
    const probe = new URL(`/__canvas-probe-${Math.random().toString(36).slice(2, 10)}`, target);
    if (probe.origin !== target.origin) return false;
    // A redirect is not a success, and following one could leave the app.
    const res = await fetch(probe, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
    await res.body?.cancel();
    return res.status < 300;
  } catch {
    return false;
  }
}
