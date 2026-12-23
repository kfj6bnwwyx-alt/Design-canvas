import { describe, expect, it } from 'vitest';
import { linkedDrafts } from './draftLinks.ts';

const names = (...n: string[]) => new Set(n);
const found = (html: string, existing: Set<string>, slug = 'home') =>
  [...new Set(linkedDrafts(html, slug, existing))].sort();

/** The reviewer's landing page: ordinary markup that names classes, ids, tags and API paths, and links to no draft. */
const LANDING = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Acme</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap">
<style>.card{padding:16px}.hero{display:grid}.nav a{color:#333}.button{border-radius:8px}</style></head>
<body><nav class="nav"><a href="#home">Home</a><a href="#pricing">Pricing</a><a href="#login">Log in</a></nav>
<section class="hero" id="hero"><h1>Build faster</h1><button class="button" data-variant="primary" type="button">Get started</button></section>
<section id="features" class="card"><img src="/logo.svg" alt="logo"><p>Our dashboard shows everything.</p></section>
<footer class="footer"><a href="/terms">Terms</a></footer>
<script>
  document.querySelectorAll('a').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
  const el = document.createElement('div'); el.className = 'modal'; el.dataset.state = 'test';
  const menu = document.querySelector('.menu'); fetch('/api/settings').catch(() => {});
  if (/^v2$/.test(location.hash)) console.log('profile');
</script></body></html>`;
const STALE = names(
  ...'index home a test pricing hero card button modal menu nav footer login signup settings profile dashboard v2 en features primary onboarding checkout-v2 about blog'.split(
    ' ',
  ),
);

describe('linkedDrafts', () => {
  it('finds nothing in ordinary markup whose classes, ids, tags and API paths share draft names', () => {
    expect(found(LANDING, STALE, 'landing')).toEqual([]);
  });

  it('follows the addresses of links, sources, forms, srcsets and a refresh, short names included', () => {
    const html = `<a href="a">x</a><img src="./nav.html"><form action="/card"><button formaction="hero?x=1">
      <div data-href="footer#top"></div><img srcset="test.html 1x, button.html 2x">
      <meta http-equiv="refresh" content="0; url=pricing">`;
    expect(found(html, STALE)).toEqual(['a', 'button', 'card', 'footer', 'hero', 'nav', 'pricing', 'test']);
  });

  it('follows what a script navigates to', () => {
    const html = `<button onclick="location.assign('checkout')">Buy</button><script>window.open("pricing");
      location.href = './a.html'; window.location = '/nav'; router.push('card?x=1'); navigate(\`hero#top\`);
      fetch('footer'); link.href = 'button'; location.replace("test");</script>`;
    const existing = names('checkout', 'pricing', 'a', 'nav', 'card', 'hero', 'footer', 'button', 'test');
    expect(found(html, existing)).toEqual([...existing].sort());
  });

  it('follows a link a script writes out with its quotes escaped', () => {
    const html = `<script>list.innerHTML = "<a href=\\"team\\">Team</a>" + '<a href=\\'faq\\'>FAQ</a>';</script>`;
    expect(found(html, names('team', 'faq'))).toEqual(['faq', 'team']);
  });

  it('keeps any quoted name followed by .html, wherever it is', () => {
    expect(found(`<script>const pages = { next: 'flows/signup.html?step=2' };</script>`, STALE)).toEqual(['signup']);
  });

  it('ignores a draft name a script uses as a class, a selector, a value or an API path', () => {
    const html = `<script>const next = \`faq\`; el.className = 'card'; el.dataset.state = 'test';
      document.querySelector('.menu'); fetch('/api/settings'); fetch('/x/team/');</script><p>Our home team</p>`;
    expect(found(html, names('faq', 'card', 'test', 'menu', 'settings', 'team', 'home'))).toEqual([]);
  });

  it('keeps the names in a script that builds the address it goes to', () => {
    const built = (script: string) =>
      found(`<button onclick="go('pricing')">x</button><script>${script}</script>`, STALE);
    expect(built(`function go(n) { location.href = '/' + n }`)).toEqual(['pricing']);
    const DOLLAR = '$';
    expect(built(`const go = (n) => location.assign(\`/__canvas-draft/${DOLLAR}{n}\`);`)).toEqual(['pricing']);
    expect(
      built(`const pages = ['about', "/blog.html", 'login?x=1']; function go(n) { window.open(pages[n]) }`),
    ).toEqual(['about', 'blog', 'login', 'pricing']);
    expect(built('const go = (n) => router.push(routes[n]); const routes = { a: "./signup/" };')).toEqual([
      'pricing',
      'signup',
    ]);
  });

  it('reads a data attribute as a name only where a script builds addresses', () => {
    const page = (script: string) => `<a data-page="team">x</a><script>${script}</script>`;
    expect(found(page('location = el.dataset.page'), names('team'))).toEqual(['team']);
    expect(found(page("el.className = 'on'"), names('team'))).toEqual([]);
  });

  it('takes a script that only compares or goes to fixed addresses as building none', () => {
    const script = `if (location.href == 'x' || location.href !== a) {} location.assign('checkout'); const c = 'card';
      // don't
      window.open('pricing', '_blank'); text.replace(/x/, y); list.push(z);`;
    expect(found(`<script>${script}</script>`, STALE)).toEqual(['checkout', 'pricing']);
  });

  it('still finds a draft by its whole address anywhere, escaped or not', () => {
    expect(found('<p>see /__canvas-draft/old%2Dpage</p>', names())).toEqual(['old-page']);
  });
});
