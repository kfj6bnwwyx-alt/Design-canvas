// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Overrides } from './overrides.ts';
import { serializePage } from './pageSerialize.ts';
import { SharedImages } from './sharedImages.ts';

const html = (o: Parameters<typeof serializePage>[1] = {}) => {
  const out = serializePage(document, o);
  if ('tooMany' in out) throw new Error('too many');
  return out.html;
};

beforeEach(() => {
  document.head.innerHTML = '<title>Shop</title>';
  document.body.innerHTML = '';
  document.body.removeAttribute('style');
});

describe('serializePage', () => {
  describe('what a page marks private', () => {
    it('is written with its text as blocks of the same length, spaces kept, and what is around it as it is', () => {
      document.body.innerHTML =
        '<p id="open">Open: $4.00</p><div data-canvas-private><h2>Jane Doe</h2><p>Owes <b>$120.50</b></p></div>';
      const out = html();
      expect(out).toContain('Open: $4.00');
      expect(out).not.toMatch(/Jane|Doe|120|Owes/);
      expect(out).toContain('<h2>\u2588\u2588\u2588\u2588 \u2588\u2588\u2588</h2>');
      expect(out).toContain('<b>\u2588\u2588\u2588\u2588\u2588\u2588\u2588</b>');
    });

    it.each([
      '<div data-private>',
      '<div data-sl="mask">',
      '<div class="ph-no-capture">',
      '<div class="fs-mask">',
      '<div class="fs-exclude">',
      '<div data-hj-suppress>',
      '<div class="sentry-mask">',
      '<div class="sentry-block">',
      '<div data-rrweb-ignore>',
      '<div class="rr-block">',
    ])('is told by the mark %s', (open) => {
      document.body.innerHTML = `${open}Secret words</div><p>Public words</p>`;
      const out = html();
      expect(out).not.toContain('Secret');
      expect(out).toContain('Public words');
    });

    it('keeps no attribute that says something, and no picture, whatever was carried for it', () => {
      document.body.innerHTML =
        '<div class="ph-no-capture" title="Jane\'s card"><img src="/face.png" alt="Jane Doe" width="40" height="40" srcset="/f2.png 2x">' +
        '<picture><source srcset="/s.png"><img src="/p.png"></picture><input value="x" aria-label="Card number"></div>';
      const face = document.querySelector('img') as Element;
      const out = html({ images: new Map([[face, 'data:image/png;base64,AAAA']]) });
      expect(out).not.toMatch(/Jane|Doe|Card number|face\.png|f2\.png|s\.png|p\.png|base64|<source/);
      expect(out).not.toMatch(/ (title|alt|aria-label|value)\b/);
      expect(out).toContain('<img width="40" height="40">');
    });

    it('leaves its backgrounds out by a rule of the snapshot, and writes it once', () => {
      document.body.innerHTML =
        '<div data-canvas-private style="background:url(/a.png)">x</div><div data-private>y</div>';
      const out = html();
      expect(out).toContain('data-canvas-masked');
      expect(out.match(/<style data-canvas-masked-style>/g)).toHaveLength(1);
      expect(out).toMatch(/\[data-canvas-masked\] \*::before[^}]*background-image:none!important/);
      expect(html().includes('data-canvas-masked-style')).toBe(true);
      document.body.innerHTML = '<p>Nothing private</p>';
      expect(html()).not.toContain('data-canvas-masked');
    });

    it('names no address: not an svg picture, a use of another file, a link, nor a url in an inline style', () => {
      document.body.innerHTML =
        '<div data-canvas-private><a href="/customers/jane-doe?tab=billing">Open</a>' +
        '<svg width="20" height="20"><image href="/secret-a.png"/><image xlink:href="/secret-b.png"/>' +
        '<use href="/sprite.svg#jane"/><use href="#local"/><filter><feImage href="/secret-c.png"/></filter></svg>' +
        '<ul style="list-style-image:url(/secret-d.png);mask-image:url(/secret-e.svg);color:red">' +
        '<li style="border-image:url(/secret-f.png) 30;content:url(/secret-g.png)">x</li></ul>' +
        '<iframe srcdoc="<p>Jane Doe</p>" src="/secret-h"></iframe></div>';
      const out = html();
      expect(out).not.toMatch(/customers|jane|secret-|sprite|srcdoc|url\(/i);
      expect(out).not.toMatch(/#local|color:red/);
    });

    it('keeps the border box it had, with box-sizing, so padding and border are not counted twice', () => {
      document.body.innerHTML =
        '<div data-canvas-private style="padding:9px;border:1px solid red">Words</div>' +
        '<span data-canvas-private style="display:inline">inline</span><div data-canvas-private><svg width="30" height="20"></svg><img src="/x.png" width="10" height="10" style="display:inline"></div>';
      const rect = (w: number, h: number) =>
        ({ width: w, height: h, top: 0, left: 0, right: w, bottom: h, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
      const sizes: Record<string, DOMRect> = {
        DIV: rect(278, 122),
        SVG: rect(30, 20),
        IMG: rect(10, 10),
        SPAN: rect(40, 16),
      };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return sizes[this.tagName.toUpperCase()] ?? rect(0, 0);
      });
      const out = html();
      vi.restoreAllMocks();
      expect(out).toMatch(
        /box-sizing:border-box!important;width:278px!important;height:122px!important;overflow:hidden!important/,
      );
      expect(out).toMatch(/<svg[^>]*width:30px!important;height:20px!important/);
      expect(out).toMatch(/<img[^>]*box-sizing:border-box!important;width:10px!important;height:10px!important/);
      // An img with no src is laid out as inline text, so a picture is an inline block that clips what would widen it.
      expect(out).toMatch(/<img[^>]*overflow:hidden!important;display:inline-block!important/);
      expect(out.match(/<span[^>]*>/)?.[0]).not.toContain('width:');
    });

    it('keeps an ordinary link of the page, and a style of an unmarked element, as they are', () => {
      document.body.innerHTML = '<a href="/pricing">Pricing</a><i style="list-style-image:url(/ok.png)"></i>';
      const out = html();
      expect(out).toContain('/pricing');
      expect(out).toContain('/ok.png');
    });

    it('leaves out what is around it and says what is in it: the ids of its elements, its words in the title', () => {
      document.head.innerHTML = '<title>Invoice for Jane Doe</title><meta name="description" content="Jane Doe owes">';
      document.body.innerHTML =
        '<label for="jane-1">Name</label><p aria-describedby="open jane-1">x</p><a href="#jane-1">Go</a><i id="open"></i>' +
        '<div data-canvas-private><input id="jane-1"><b>Jane Doe</b></div>';
      const out = html();
      expect(out).not.toMatch(/jane/i);
      expect(out).toContain('<title>Invoice for \u2588\u2588\u2588\u2588 \u2588\u2588\u2588</title>');
      expect(out).toContain('aria-describedby="open"');
    });

    it('has the texts of a rule that is for it alone as blocks, and leaves the page\u2019s other rules as they are', () => {
      document.head.innerHTML =
        '<style>.who::after{content:"Jane Doe"} #jane{color:red} .icon::before{content:"\u2192"} .all::after{content:"New"}' +
        '@media (min-width:1px){.who:hover{background:url(/jane.png);width:4px}}</style>';
      document.body.innerHTML =
        '<p class="who all" id="jane" data-private>x</p><p class="all">y</p><i class="icon"></i>';
      const out = html();
      expect(out).not.toMatch(/jane/i);
      expect(out).toMatch(/content: ?"\u2588\u2588\u2588\u2588 \u2588\u2588\u2588"/);
      expect(out).toMatch(/width: ?4px/);
      expect(out).toContain('\u2192');
      expect(out).toMatch(/content: ?"New"/);
    });

    it('applies in an open shadow root, whether the host or a node in it is marked', () => {
      document.body.innerHTML = '<my-card data-canvas-private></my-card><my-note></my-note>';
      const card = document.querySelector('my-card') as Element;
      card.attachShadow({ mode: 'open' }).innerHTML = '<p>Inside the card</p>';
      const note = document.querySelector('my-note') as Element;
      note.attachShadow({ mode: 'open' }).innerHTML = '<p>Shown</p><p class="sentry-block">Hidden words</p>';
      const out = html();
      expect(out).not.toMatch(/Inside the card|Hidden words/);
      expect(out).toContain('Shown');
      expect(out.match(/data-canvas-masked-style/g)?.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('points every use of a background image, in a style attribute or a rule, at one copy of it', () => {
    document.head.innerHTML = '<style>.hero{background:url(/hero.png)}</style>';
    document.body.innerHTML = '<div class="hero"></div><div style="background-image:url(/hero.png)"></div>';
    const shared = new SharedImages(
      new Map([[`${document.baseURI.replace(/[^/]*$/, '')}hero.png`, 'data:image/png;base64,AA']]),
    );
    const out = html({ assets: { data: shared.use }, shared });
    expect(out).not.toMatch(/hero\.png/);
    expect(out.match(/var\(--canvas-img-0\)/g)).toHaveLength(2);
    expect(out.match(/data:image\/png;base64,AA/g)).toHaveLength(1);
  });

  it('shows a picture left as a link at once, not when scrolled to', () => {
    document.body.innerHTML = '<img id="a" src="/a.png" loading="lazy"><img id="b" src="/b.png" loading="lazy">';
    const kept = new Map([[document.getElementById('b') as Element, 'data:image/png;base64,AAAA']]);
    const out = html({ images: kept });
    expect(out).toMatch(/<img[^>]*id="a"[^>]*src="[^"]*a\.png"/);
    expect(out).not.toContain('loading');
  });

  it('leaves out scripts, handlers and javascript: addresses', () => {
    document.body.innerHTML = `
      <script>alert(1)</script><noscript>Turn on JavaScript</noscript>
      <button onclick="steal()">Buy</button>
      <a href="javascript:alert(1)">x</a>
      <a href=" JaVa\tscript:alert(1)">y</a>
      <img src="/a.png" onerror="steal()">`;
    const out = html();
    expect(out).not.toMatch(/alert|steal|<script|<noscript|onclick|onerror/i);
    expect(out).toContain('<button>Buy</button>');
  });

  it('makes addresses whole, against the page, so they still point at the app', () => {
    document.body.innerHTML = '<a href="/shop">Shop</a><img src="logo.png" srcset="a.png 1x, /b.png 2x">';
    const out = html();
    const origin = location.origin;
    expect(out).toContain(`href="${origin}/shop"`);
    expect(out).toContain(`srcset="${new URL('a.png', location.href).href} 1x, ${origin}/b.png 2x"`);
  });

  it('drops what fetches or navigates by itself, and keeps stylesheet and icon links', () => {
    document.head.innerHTML = `
      <base href="https://elsewhere.example/">
      <meta http-equiv="refresh" content="0;url=https://elsewhere.example">
      <link rel="prefetch" href="/next"><link rel="icon" href="/favicon.ico">`;
    const out = html();
    expect(out).not.toMatch(/<base|http-equiv|prefetch/);
    expect(out).toContain('rel="icon"');
  });

  it('writes every field empty: nothing typed is kept, even what a framework mirrors into the markup', () => {
    document.body.innerHTML = `
      <input id="q" value="typed0" placeholder="Search"><textarea id="t" placeholder="Note">typed2</textarea>
      <input type="submit" value="Buy"><input type="button" value="Go"><input type="reset" value="Clear">
      <input type="image" value="Pay" src="/pay.png">
      <div id="e" contenteditable="true"><p>typed3</p></div><div contenteditable>typed4</div>
      <div contenteditable="plaintext-only">typed5</div><div contenteditable="false">shown</div>
      <div role="textbox">typed6</div>`;
    const q = document.getElementById('q') as HTMLInputElement;
    // React keeps a controlled input's value attribute in step with what's typed.
    q.setAttribute('value', 'typed1');
    q.value = 'typed1';
    const out = html();
    expect(out).not.toMatch(/typed\d/);
    expect(out).toContain('<input id="q" placeholder="Search">');
    expect(out).toContain('<textarea id="t" placeholder="Note"></textarea>');
    expect(out).toContain(
      '<input type="submit" value="Buy"><input type="button" value="Go"><input type="reset" value="Clear">',
    );
    expect(out).toMatch(/<input type="image" value="Pay"/);
    expect(out).toContain('<div id="e" contenteditable="true"></div>');
    expect(out).toContain('<div contenteditable="false">shown</div>');
    expect(out).toContain('<div role="textbox"></div>');
  });

  it('keeps what checkboxes, radios and selects show now', () => {
    document.body.innerHTML = `
      <input id="c" type="checkbox"><input id="u" type="checkbox" checked><input id="r" type="radio" name="x">
      <select id="s"><option>a</option><option>b</option></select>`;
    (document.getElementById('c') as HTMLInputElement).checked = true;
    (document.getElementById('u') as HTMLInputElement).checked = false;
    (document.getElementById('r') as HTMLInputElement).checked = true;
    (document.getElementById('s') as HTMLSelectElement).selectedIndex = 1;
    const out = html();
    expect(out).toContain('<input id="c" type="checkbox" checked>');
    expect(out).toContain('<input id="u" type="checkbox">');
    expect(out).toContain('<input id="r" type="radio" name="x" checked>');
    expect(out).toContain('<option>a</option><option selected>b</option>');
  });

  it("never keeps a secret's value, even one the page wrote into its markup", () => {
    document.head.innerHTML =
      '<meta name="csrf-token" content="tok1"><meta name="csrf-param" content="tok6"><meta name="description" content="Shop">';
    document.body.innerHTML = `
      <input type="password" value="pw1"><input type="hidden" name="next" value="hid1">
      <input autocomplete="cc-number" value="4111"><input name="api_token" value="tok2"><textarea name="secret">tok3</textarea>
      <div data-csrf="tok4" data-auth-token="tok5" data-api-key="tok7" data-apikey="tok8" data-session-id="tok9" data-kind="card">x</div>`;
    const out = html();
    expect(out).not.toMatch(/tok\d|pw\d|hid1|4111/);
    expect(out).toContain('<meta name="description" content="Shop">');
    // The attribute stays, so a selector on it still matches; only its value goes.
    expect(out).toContain('<div data-csrf data-auth-token data-api-key data-apikey data-session-id data-kind="card">');
  });

  it("keeps no page state, a button's hidden value, or the query of an address in a <meta>", () => {
    document.head.innerHTML =
      '<meta property="og:image" content="https://cdn.example.com/a.png?X-Amz-Signature=sig1&x=1"><meta name="robots" content="index">';
    document.body.innerHTML = `
      <div id="app" data-page='{"component":"Shop","props":{"user":{"email":"ann@example.com"}}}'><h1>Shop</h1></div>
      <button name="intent" value="delete-42-tok">Delete</button>`;
    const out = html();
    expect(out).not.toMatch(/ann@example|sig1|delete-42/);
    expect(out).toContain('<meta property="og:image" content="https://cdn.example.com/a.png">');
    expect(out).toContain('<meta name="robots" content="index">');
    expect(out).toContain('<div id="app" data-page><h1>Shop</h1></div>');
    expect(out).toContain('<button name="intent">Delete</button>');
  });

  it("keeps attributes that only look like a secret's name inside another word", () => {
    document.body.innerHTML =
      '<div data-author="ann" data-footprint="big" data-authority="x" data-sessions="3">x</div>';
    expect(html()).toContain('<div data-author="ann" data-footprint="big" data-authority="x" data-sessions="3">');
  });

  it('keeps no one-time value of a link, nor a hidden field’s copies of what it holds', () => {
    document.body.innerHTML =
      '<a href="/join?team=4&token=ABC123">Join</a><input type="hidden" name="cart" value="ABC123" data-was="ABC124">' +
      '<input value="ABC125" data-initial="ABC125" data-kind="text"><p data-user=\'{"jwt":"ABC126"}\'>x</p>';
    const out = html();
    expect(out).not.toContain('ABC12');
    expect(out).toContain('team=4');
    expect(out).toContain('data-kind="text"');
  });

  it('leaves out <noscript>, which shows as markup where scripts are off', () => {
    document.body.innerHTML = '<noscript><p>Turn on JavaScript</p></noscript><p>ok</p>';
    expect(html()).not.toContain('JavaScript');
  });

  it("takes the canvas's previews out of inline styles, and leaves out its own nodes", () => {
    document.body.innerHTML = '<h1 style="color: red;">Hi</h1>';
    const h1 = document.querySelector('h1') as HTMLElement;
    const overrides = new Overrides();
    overrides.set(h1, 'font-size', '40px');
    overrides.set(h1, 'color', 'blue');
    document.documentElement.appendChild(document.createElement('canvas-inspector-overlay'));
    const out = html({ styleOf: (el) => overrides.pageStyle(el), skip: (el) => el.localName.startsWith('canvas-') });
    expect(h1.getAttribute('style')).toContain('40px'); // The page itself is left as it was.
    expect(out).toContain('<h1 style="color: red;">Hi</h1>');
    expect(out).not.toContain('canvas-inspector-overlay');
  });

  it('writes stylesheets as their rules, with their addresses made whole', () => {
    document.head.innerHTML = '<style>.hero { background: url(/hero.png) } </style>';
    const style = document.querySelector('style') as HTMLStyleElement;
    style.sheet?.insertRule('.added { color: green; }', 1);
    const out = html();
    expect(out).toContain(`url("${location.origin}/hero.png")`);
    expect(out).toContain('.added');
  });

  it("writes another site's stylesheet as the text it was fetched as, keeping its media", () => {
    document.head.innerHTML = '<link rel="stylesheet" media="screen" href="https://cdn.example.com/b.css">';
    const link = document.querySelector('link') as HTMLLinkElement;
    Object.defineProperty(link, 'sheet', {
      value: {
        get cssRules(): never {
          throw new DOMException('cross-origin', 'SecurityError');
        },
      },
    });
    const out = html({ sheets: new Map([[link, '.btn{color:red}']]) });
    expect(out).toContain('<style media="screen">.btn{color:red}</style>');
    expect(out).not.toContain('cdn.example.com');
  });

  it('keeps an open shadow root as a declarative one', () => {
    document.body.innerHTML = '<x-card></x-card>';
    const host = document.querySelector('x-card') as HTMLElement;
    host.attachShadow({ mode: 'open' }).innerHTML = '<p>Inside</p><script>1</script>';
    const out = html();
    expect(out).toContain('<x-card><template shadowrootmode="open"><p>Inside</p></template></x-card>');
  });

  it('shows inlined pictures as data, in place of every source', () => {
    document.body.innerHTML = '<picture><source srcset="/a.webp"><img src="/a.png" srcset="/a2.png 2x"></picture>';
    const img = document.querySelector('img') as HTMLImageElement;
    const out = html({ images: new Map([[img, 'data:image/png;base64,AAAA']]) });
    expect(out).toContain('<picture><img src="data:image/png;base64,AAAA"></picture>');
  });

  it('keeps the size a picture had on the page when it is carried as a smaller copy', () => {
    document.body.innerHTML = '<img src="/a.png" srcset="/a2.png 2x"><img src="/b.png" width="50">';
    const [a, b] = [...document.querySelectorAll('img')] as HTMLImageElement[];
    for (const img of [a, b])
      Object.defineProperties(img, { naturalWidth: { value: 400 }, naturalHeight: { value: 200 } });
    const out = html({
      images: new Map([
        [a, 'data:image/webp;base64,AAAA'],
        [b, 'data:image/webp;base64,BBBB'],
      ]),
    });
    expect(out).toContain('<img src="data:image/webp;base64,AAAA" width="400" height="200">');
    expect(out).toContain('<img src="data:image/webp;base64,BBBB" width="50">');
  });

  it('keeps a frame as an empty box', () => {
    document.body.innerHTML = '<iframe src="https://elsewhere.example/" srcdoc="<script>1</script>"></iframe>';
    const out = html();
    expect(out).not.toMatch(/elsewhere|srcdoc|<iframe/);
    expect(out).toMatch(/<div style="width:\d+px;height:\d+px"><\/div>/);
  });

  it('marks where the page was scrolled to', () => {
    expect(html({ scrollY: 420 })).toMatch(/<div id="canvas-last-seen" style="[^"]*top:420px/);
    expect(html({ scrollY: 0 })).not.toContain('canvas-last-seen');
  });

  it('gives up on a page with too many elements, and says how many', () => {
    document.body.innerHTML = '<p>a</p>'.repeat(50);
    expect(serializePage(document, { maxElements: 20 })).toEqual({ tooMany: expect.any(Number) });
  });

  it('keeps text that looks like markup as text', () => {
    document.body.innerHTML = '<p></p>';
    (document.querySelector('p') as HTMLElement).textContent = '<img src=x onerror=alert(1)>';
    expect(html()).toContain('<p>&#60;img src=x onerror=alert(1)&#62;</p>');
  });
});
