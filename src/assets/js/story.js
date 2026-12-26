// The article of a story's page. Shared by the website build (the pages of the last 7 days, scripts/lib/pages.mjs) and
// the browser (old-page.js: older stories have no page of their own), so both look the same.
import { T, clock, esc, fixHTML, storyHTML, thumb } from "./ui.js";

const LANGS = ["hi", "en"];
// Text in both languages; the page shows one of them (html[data-lang]).
export const bi = (hi, en, tag = "span", attrs = "") =>
  `<${tag} class="l-hi" lang="hi"${attrs}>${hi}</${tag}><${tag} class="l-en" lang="en"${attrs}>${en}</${tag}>`;
export const biT = (key) => bi(esc(T.hi[key]), esc(T.en[key]));

// s: { i, t, u, pub, also: the other newspapers with the same news, img, photo: the photo's newspaper when it is another
// one, g, fix, hi: { h, src, pn, b, q, by }, en: { … } }; groups: { crime: { icon, hi, en } };
// shareUrl: the full address of the story; proxy: the small-photo service
export function articleHTML(s, { base, groups, shareUrl, proxy }) {
  const both = (f) => LANGS.map(f).join("");
  const head = (l) => `<div class="l-${l}" lang="${l}"><h1 class="st__h">${esc(s[l].h)}</h1><p class="st__meta">${esc(s[l].src)} · <time datetime="${new Date(s.t * 1000).toISOString()}">${esc(clock(s.t, l))}</time>${s[l].pn ? ` · ${esc(s[l].pn)}` : ""}${s.also?.length ? ` · <span class="it__also">${esc(T[l].alsoN(s.also.length))}</span>` : ""}</p></div>`;
  const chips = s.g
    .filter((g) => groups[g])
    .map((g) => `<a class="chip chip--small" href="${base}/${g}/">${groups[g].icon} ${bi(esc(groups[g].hi), esc(groups[g].en))}</a>`)
    .join("");
  const photo = s.img ? `<figure class="st__fig"><img src="${esc(thumb(s.img, 480, 270, proxy))}" data-full="${esc(s.img)}" alt="" loading="lazy" decoding="async" width="480" height="270"><figcaption>${biT("photo")}: ${bi(esc(s.photo?.hi || s.hi.src), esc(s.photo?.en || s.en.src))}</figcaption></figure>` : "";
  const sources = [{ u: s.u, pub: s.pub }, ...(s.also || [])]
    .map((a) => `<li><a href="${esc(a.u)}" target="_blank" rel="noopener nofollow">${bi(esc(a.pub.hi), esc(a.pub.en))} ↗</a></li>`)
    .join("");
  const share = `<div class="share">
<a class="btn btn--wa" href="https://wa.me/?text=${encodeURIComponent(`${s.hi.h} ${shareUrl}`)}" target="_blank" rel="noopener">WhatsApp</a>
<a class="btn" href="https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(s.en.h)}" target="_blank" rel="noopener">X</a>
<a class="btn" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener">Facebook</a>
<button type="button" class="btn" data-copy="${esc(shareUrl)}">${biT("copy")}</button>
</div>`;
  return `<article class="st" data-id="${s.i}">
<div class="st__groups">${chips}</div>
${both(head)}
${both((l) => fixHTML(s.fix, l))}
${both((l) => `<div class="st__ans l-${l}" lang="${l}">${storyHTML(s[l], l)}</div>`)}
${photo}
<section class="st__src"><h2>${biT("sources")}</h2><ul>${sources}</ul></section>
${share}
</article>`;
}
