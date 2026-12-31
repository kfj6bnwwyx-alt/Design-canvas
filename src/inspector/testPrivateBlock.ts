// A marked block that names a person in every place markup has room for, for the tests of what is left out of it.

/** Whatever of the block's own is said anywhere: every value in it holds one of these. */
export const SAID = /jane|okafor|t0k3n|4111/i;

/** What is in the block; `open` is the marked element's own tag. */
export const privateBlock = (open = '<section data-canvas-private>'): string =>
  `${open}
  <!-- Jane Okafor -->
  <h2 id="jane-okafor" title="Jane Okafor" aria-label="Jane Okafor" data-user="jane" lang="x-jane">Jane Okafor</h2>
  <a class="link" href="/customers/jane?token=T0K3N" ping="/p/jane" target="jane">Open</a>
  <a href="#jane-okafor">Up</a>
  <img src="/faces/jane.png" srcset="/faces/jane@2x.png 2x" alt="Jane Okafor" width="40" height="40">
  <input name="jane" value="Jane Okafor" placeholder="Jane Okafor" type="text">
  <input type="hidden" name="csrf" value="T0K3N" data-initial="Jane">
  <input type="checkbox" checked value="jane">
  <progress value="4111" max="9999">4111</progress>
  <meter value="4111" min="1" max="9999"></meter>
  <select><option value="jane" label="Jane Okafor" selected>Jane Okafor</option></select>
  <datalist><option value="Jane Okafor"></option></datalist>
  <textarea placeholder="Jane">Jane Okafor</textarea>
  <p class="row bg-[url(/jane.png)]" style="--user: Jane; color: red; width: 40px; background: url(/jane.png); content: 'Jane'">Jane</p>
  <style>.who::after { content: "Jane Okafor" } .jane { --name: Jane }</style>
  <svg viewBox="0 0 20 20" width="20" height="20"><title>Jane Okafor</title><desc>Jane</desc><text>Jane</text><path d="M4111 0"/><image href="/jane.png"/></svg>
  <math><mi>Jane</mi></math>
  <meta name="csrf-token" content="T0K3N">
  <iframe src="/jane" title="Jane" name="jane" srcdoc="<p>Jane</p>"></iframe>
  <template><p>Jane Okafor</p></template>
  <script>window.user = "Jane"</script>
</section>`.replace('</section>', `</${/^<([\w-]+)/.exec(open)?.[1] ?? 'section'}>`);
