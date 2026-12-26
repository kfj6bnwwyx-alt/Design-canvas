import { describe, expect, it } from 'vitest';
import { namedPaths } from './namedPaths.ts';
import { rootedAddresses } from './rootedAddresses.ts';

const at = new URL('http://site.example/blog/post.html?id=1');
const rooted = (html: string, page = at) => rootedAddresses(html, page);

describe('a page’s relative addresses, as its draft takes them', () => {
  it('are made paths from the root, with their query and hash as written', () => {
    const out = rooted(`<link rel="stylesheet" href="css/post.css?v=%20a b"><img src="../img/a.png#top">
      <video poster="./p.jpg"></video><input type="image" src="go.png"><svg><image href="i.svg"/></svg>
      <a href="other.html?x=1#y">a</a><a href="?page=2">b</a><form action="send"><button formaction="../keep">c</button></form>`);
    for (const address of [
      'href="/blog/css/post.css?v=%20a b"',
      'src="/img/a.png#top"',
      'poster="/blog/p.jpg"',
      'src="/blog/go.png"',
      'href="/blog/i.svg"',
      'href="/blog/other.html?x=1#y"',
      'href="/blog/post.html?page=2"',
      'action="/blog/send"',
      'formaction="/keep"',
    ])
      expect(out).toContain(address);
  });

  it('are made so in a srcset and in the page’s own styles', () => {
    const out = rooted(`<img srcset="a.png 1x, ../b.png 2x, /c.png 3x">
      <style>@import "more.css"; a { background: url(fonts/x.woff2) } b { background: url('y.png?q') }</style>
      <p style="background-image: url(&quot;z.png&quot;)">x</p>`);
    expect(out).toContain('srcset="/blog/a.png 1x, /b.png 2x, /c.png 3x"');
    expect(out).toContain('@import "/blog/more.css"; a { background: url(/blog/fonts/x.woff2) }');
    expect(out).toContain("url('/blog/y.png?q')");
    expect(out).toContain('style="background-image: url(&quot;/blog/z.png&quot;)"');
  });

  it('are made so for media, what is embedded and scripts, which the draft would ask for beside itself', () => {
    const out = rooted(`<video src="v/clip.mp4#t=2"><source src="v/clip.webm?q=1"><track src="v/en.vtt"></video>
      <audio src="../a.mp3"></audio><object data="o.swf"></object><embed src="e.pdf"><script src="js/app.js?v=3"></script>
      <video><source srcset="s.mp4, ../t.mp4 2x"></video><script src="https://cdn.example/x.js"></script>`);
    for (const address of [
      'src="/blog/v/clip.mp4#t=2"',
      'src="/blog/v/clip.webm?q=1"',
      'src="/blog/v/en.vtt"',
      'src="/a.mp3"',
      'data="/blog/o.swf"',
      'src="/blog/e.pdf"',
      'src="/blog/js/app.js?v=3"',
      'srcset="/blog/s.mp4, /t.mp4 2x"',
      'src="https://cdn.example/x.js"',
    ])
      expect(out).toContain(address);
  });

  it('go from the base address for media too', () => {
    expect(rooted('<base href="/assets/"><audio src="a.mp3"></audio>')).toContain('src="/assets/a.mp3"');
  });

  it('are quoted where the folder’s name would end an unquoted url()', () => {
    expect(rooted('<style>a{b:url(x.png)}</style>', new URL('http://site.example/(a)/p'))).toContain(
      'url("/(a)/x.png")',
    );
  });

  it('go from the page’s base address, which the draft then has no use for', () => {
    const out = rooted('<base href="/assets/" target="_blank"><img src="x.png">');
    expect(out).toContain('<img src="/assets/x.png">');
    expect(out).toContain('<base target="_blank">');
  });

  it('stay with the other origin a base names', () => {
    const out = rooted('<base href="https://cdn.example/v1/"><img src="x.png"><img src="/y.png">');
    expect(out).toContain('src="https://cdn.example/v1/x.png"');
    expect(out).toContain('src="https://cdn.example/y.png"');
    expect(out).not.toContain('<base href');
  });

  it('never turn into another host’s address', () => {
    expect(rooted('<a href=".//evil.example/x">a</a>', new URL('http://site.example/p'))).toContain(
      'href="/.//evil.example/x"',
    );
  });

  it('leave everything else as written, the whole page included', () => {
    const html = `<!doctype html><img src="/a.png" srcset="/b.png 1x"><img src="http://site.example/c.png">
      <img src="//other.example/d.png"><img src="data:image/png,x"><img src="blob:x"><a href="#top">t</a><a href="">e</a>
      <a href="mailto:a@b.example">m</a><a href="\\\\other.example\\x">w</a><style>a{b:url(/e.png)}</style><p>no <b>change</p>`;
    expect(rooted(html)).toBe(html);
  });

  it('are the paths the draft is allowed to load', () => {
    const html = `<base href="v2/"><link rel="stylesheet" href="s.css"><img src="../a.png" srcset="b.png 1x">
      <style>a{b:url(c.png)}</style>`;
    const drawn = rooted(html);
    for (const path of namedPaths(html, at)) expect(drawn).toContain(path);
    expect(namedPaths(drawn, new URL('http://site.example/__canvas-draft/post')).sort()).toEqual(
      namedPaths(html, at).sort(),
    );
  });
});
