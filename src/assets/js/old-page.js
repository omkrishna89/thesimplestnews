// The page of an older story, which has no page of its own any more: 404.html for its old address (/story/<id>/), and
// /old/?s=<id>, the address for sharing it. The story comes from the compressed files (old.js) and looks as before.
import { articleHTML, biT } from "./story.js";
import { start, story } from "./old.js";

const D = document;
const H = D.documentElement;
const main = D.querySelector("[data-old-story]");
const base = D.body.dataset.base || "";
const id = (/\/story\/(\w+)\/?$/.exec(location.pathname) || /[?&]s=(\w+)/.exec(location.search) || [])[1];

// the site's groups, from the buttons at the top: { crime: { icon, hi, en } }
const groups = {};
for (const a of D.querySelectorAll(".gnav .chip[data-g]")) {
  const [icon, hi, en] = [...a.children].map((x) => x.textContent);
  groups[a.dataset.g] = { icon, hi, en };
}

async function show() {
  let s = null;
  try {
    s = await story(id);
  } catch {
    // no internet just now
    const wait = main.querySelector(".old__wait");
    wait.innerHTML = `${biT("olderFail")}<br><br><button type="button" class="btn">${biT("retry")}</button>`;
    wait.querySelector("button").onclick = show;
    return;
  }
  if (!s) return H.removeAttribute("data-old"); // "Page not found"
  const shareUrl = main.dataset.share + id;
  main.className = "wrap";
  main.innerHTML = `<div class="main">${articleHTML(s, { base, groups, shareUrl, proxy: main.dataset.proxy })}</div>`;
  // (many websites delete the photos of old news: after the small and the full photo have failed, no empty space stays)
  const img = main.querySelector(".st__fig img");
  let failed = 0;
  if (img) img.onerror = () => ++failed > 1 && img.closest("figure").remove();
  D.title = `${s.hi.h} | ${s.en.h} — The Simplest News`;
  D.querySelector('link[rel="canonical"]').href = shareUrl;
  history.replaceState(history.state, "", `${base}/old/?s=${id}`); // (this address also works when it is copied)
}
if (id) {
  start(base);
  show();
} else H.removeAttribute("data-old");
