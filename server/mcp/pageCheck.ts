/** A slash at the end or not is the commonest wrong guess at a path, and one the app can answer for. */
const otherSlash = (page: string) => {
  const [path, rest = ''] = page.split(/(?=[?#])/, 2);
  if (path === '/') return null;
  return `${path.endsWith('/') ? path.slice(0, -1) : `${path}/`}${rest}`;
};

/** What to say when the app answers every path, so that it serving a page proves nothing about the page. */
export const catchAllNote = (about: string) =>
  `This app answers every path, so it can't be told whether ${about}. Check with screenshot_page.`;

/** Why a page can't be shown, with what to do about it, or null when the app serves it. */
export async function whyPageMissing(page: string, exists: (page: string) => Promise<boolean>): Promise<string | null> {
  if (await exists(page)) return null;
  const other = otherSlash(page);
  if (other && (await exists(other))) return `The app doesn't serve ${page}, but it does serve ${other}. Use that.`;
  return (
    `The app doesn't serve ${page}, so its screen would be empty. Check the path in the app's router or files, and ` +
    "that its dev server is up. Build the page first, use draft_screen if it's only an idea, or pass allow_missing " +
    'if the user wants a screen waiting for it.'
  );
}
