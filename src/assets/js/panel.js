// The panel "Your place": the reader finds it with GPS, types it (town, tehsil, district or PIN code) or taps it in the
// lists. The names, PIN codes and maps are in place.js, which is loaded only when this panel opens.
import { T, esc } from "./ui.js";

const D = globalThis.document; // (the tests run without a browser)

// ---------- how a place is written (the top bar needs this too) ----------
const uniq = (list) => [...new Set(list.filter(Boolean))];
// The names of a place in the reader's language, each only once:
//   short: "Sanganer" · bar: "Sanganer, Jaipur, Rajasthan" · line: "Sanganer, Jaipur district, Rajasthan"
// loc.names = { d, t, l } in English and names.hi = the same in Hindi. A guess from the internet address has only English
// names: P, the site's own list, knows the Hindi ones of the districts and the biggest towns.
export function placeText(loc, lang, P) {
  const L = T[lang].place;
  const names = loc.names || {};
  const name = (k, ...keys) => (lang === "hi" && (names.hi?.[k] || P?.names?.[[loc.s, loc.d, ...keys].join("/")])) || names[k] || "";
  const state = P?.states?.[loc.s]?.[lang] || "";
  const district = loc.d ? name("d") : "";
  // (a town with the name of its district: the district's name is known in both languages)
  const town = ((loc.l || loc.t) === loc.d && district) || name("l", loc.l) || name("t", loc.t);
  const bar = uniq([town, district, state]);
  const line = uniq([town, district && district !== town && district !== state && L.district(district), state]);
  if (!bar.length && loc.c !== "in") return { short: L.world, bar: L.world, line: L.world };
  return { short: bar[0] || "", bar: bar.join(", "), line: line.join(", ") };
}

// The PIN code in the typed text: "३०२ ०२९" -> "302029", "PIN 302029" or "Sanganer, Jaipur 302029" -> "302029";
// "3020" and "PIN 3020" -> "3020" (not all of it is typed yet); "" when there is none
export function pinDigits(text) {
  const t = text.replace(/[०-९]/g, (c) => c.charCodeAt(0) - 0x966).replace(/^\s*(pin|पिन)\s*(code|कोड)?(?=[\s\d:.-]*\d)/i, "");
  const all = t.replace(/[\s:.-]/g, "");
  return /^\d+$/.test(all) ? all : (/(?:^|\D)([1-9]\d\d) ?(\d{3})(?!\d)/.exec(t) || []).slice(1).join("");
}

// A name with the typed letters in colour
export const markHit = (name, [from, to] = [0, 0]) => (to > from ? `${esc(name.slice(0, from))}<mark>${esc(name.slice(from, to))}</mark>${esc(name.slice(to))}` : esc(name));

// A whole state as the reader's place
export const wholeState = (s) => ({ c: "in", s, d: "", t: "", l: "", approx: false, by: "hand", names: { d: "", t: "", l: "" }, at: Date.now() });

// ---------- the panel ----------
// app = what the panel needs from the page:
//   lang() the language · fine: a computer with a mouse · page() the site's list of states { states, names }, or null
//   place() place.js, or null when it can't be loaded · loc() the reader's place (approx: only a guess), or null
//   save(loc) keeps the reader's own place · news(loc) shows the news from there
const AGAIN = "placeAgain"; // (iPhones: the panel opens again after the page was loaded anew)
const device = () => (/android/i.test(navigator.userAgent) ? "android" : /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "ios" : "other");

export function placePanel(app) {
  let lang = "en";
  let L = null; // the panel's words
  let P = null; // the page's list of states
  let box = null; // the open panel, and its parts that change
  let part = {};
  let opener = null; // the button that opened it: the focus goes back there
  let watcher = null;
  let rows = []; // the list on the screen: { name, sub, hit } with a place (loc) or the next list (open)
  let here = null; // the open list of states, districts or towns: it comes back when the box is emptied
  let up = null; // the list before it ("Back"), and the names tapped on the way
  let trail = [];
  let newest = 0; // only the newest list is drawn: typing is quicker than a slow phone
  let typing = 0;
  let gps = null; // GPS is looking: { ctrl, step }
  let answer = null; // what it answered (place.js > findMe)
  let guessNo = false; // the guess is wrong, the reader says

  // Some people tap everything twice: the second tap must not close or choose what the first one has opened …
  let taps = []; // (the last two)
  D.addEventListener("click", (e) => (taps = [taps[1] || e, e]), true);
  const twice = ([a, b] = taps) => a !== b && b.timeStamp - a.timeStamp < 350 && Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY) < 30;

  const btn = (does, text, cls = "btn") => `<button type="button" class="${cls}" data-pl="${does}">${esc(text)}</button>`;

  function open(from, reloaded = false) {
    if (box) return;
    lang = app.lang();
    L = T[lang].place;
    opener = from;
    trail = [];
    answer = null;
    guessNo = false;
    const bg = D.createElement("div");
    bg.className = "pop-bg";
    bg.addEventListener("click", () => twice() || close());
    bg.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false }); // (older iPhones would scroll the page behind)
    box = D.createElement("div");
    box.className = "pop pop--place";
    box.lang = lang;
    box.tabIndex = -1;
    for (const [k, v] of [["role", "dialog"], ["aria-modal", "true"], ["aria-labelledby", "pl-h"]]) box.setAttribute(k, v);
    box.innerHTML = `<div class="pl__top"><h2 id="pl-h">${esc(L.title)}</h2>${btn("close", "✕", "pop__x")}</div>
<div class="pl__body" data-pl-body>
<p class="pl__now" data-pl-now></p>
<button type="button" class="pl__gps" data-pl-gps data-pl="gps"><span aria-hidden="true">📍</span> ${esc(L.gps)}</button>
<div class="pl__msg" data-pl-msg role="status"></div>
<div class="pl__msg" data-pl-ask></div>
<p class="pl__or" data-pl-or><span>${esc(L.or)}</span></p>
<label class="pl__in"><span aria-hidden="true">🔍</span><input type="search" data-pl-input placeholder="${esc(L.box)}" aria-label="${esc(L.box)}" maxlength="60" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label>
<p class="sr" data-pl-say role="status"></p>
<div class="pl__lists" data-pl-lists></div>
</div>`;
    part = Object.fromEntries(["body", "now", "gps", "msg", "ask", "or", "input", "say", "lists"].map((k) => [k, box.querySelector(`[data-pl-${k}]`)]));
    part.bg = bg;
    box.querySelector(".pop__x").setAttribute("aria-label", T[lang].close);
    box.addEventListener("click", tapped);
    part.input.addEventListener("input", typed);
    part.input.addEventListener("focus", room);
    addEventListener("keydown", key);
    // the page behind can't be scrolled, tapped or read out while the panel is open
    for (const el of D.body.children) el.inert = true;
    const H = D.documentElement;
    H.style.setProperty("--bar", `${innerWidth - H.clientWidth}px`);
    H.classList.add("is-fixed");
    D.body.append(bg, box);
    for (const e of ["resize", "scroll"]) window.visualViewport?.addEventListener(e, fit);
    fit();
    // the Back button of Android closes the panel (in browsers that can tell us)
    if (window.CloseWatcher) (watcher = new CloseWatcher()).onclose = close;
    drawNow();
    drawGps(reloaded ? L.reloaded : "");
    here = states;
    show(states);
    (app.fine ? part.input : box).focus({ preventScroll: true });
    app.page().then((list) => {
      P = list;
      drawNow(); // (now with the state's name)
    });
    // (without place.js the reader can still choose the state)
    names().catch(() => box && here === states && !part.input.value && show(again));
  }

  function close() {
    if (!box) return;
    newest++;
    clearTimeout(typing);
    removeEventListener("keydown", key);
    for (const e of ["resize", "scroll"]) window.visualViewport?.removeEventListener(e, fit);
    watcher?.destroy();
    watcher = null;
    part.bg.remove();
    box.remove();
    box = null;
    for (const el of D.body.children) el.inert = false;
    D.documentElement.classList.remove("is-fixed");
    // (… nor open the story that is now below the finger)
    D.addEventListener("click", (e) => twice() && (e.preventDefault(), e.stopPropagation()), { capture: true, once: true });
    (opener?.isConnected ? opener : D.querySelector("[data-loc-chip]"))?.focus({ preventScroll: true });
  }

  // A phone's keyboard covers the lower part of the page: the panel then stands on it and uses all the room above
  function fit() {
    const v = window.visualViewport;
    if (!v || v.scale > 1.01) return; // (made bigger with two fingers: nothing moves)
    box.style.setProperty("--vh", `${v.height}px`);
    box.style.setProperty("--kb", `${Math.max(0, innerHeight - v.offsetTop - v.height)}px`);
    room();
  }
  // Little room below the box: it moves to the top of the panel, so the first suggestions are always seen
  const boxTop = () => part.or.offsetTop + part.or.offsetHeight;
  function room() {
    if (D.activeElement === part.input && part.body.clientHeight + part.body.scrollTop - boxTop() < 280) part.body.scrollTop = boxTop();
  }

  // ---------- GPS ----------
  async function find() {
    if (gps) return; // (one question at a time)
    const me = (gps = { ctrl: new AbortController(), step: "" });
    answer = null;
    drawNow();
    drawGps();
    const onStep = (step) => {
      me.step = step;
      if (gps === me) drawGps();
    };
    const long = setTimeout(() => me.step === "ask" && onStep("askLong"), 12000); // (inside some apps no question appears)
    const r = await names()
      .then((m) => m.findMe({ onStep, signal: me.ctrl.signal }))
      .catch(() => ({ ok: false, why: "nomap" }));
    clearTimeout(long);
    if (gps !== me) return; // the reader has chosen a place by hand meanwhile
    gps = null;
    answer = r;
    if (r.ok) app.save(r.loc);
    if (!box) return;
    drawNow();
    drawGps();
    if (r.ok || !part.input.value) part.body.scrollTop = 0;
  }
  function drawGps(note = "") {
    if (!box) return;
    const had = part.msg.contains(D.activeElement);
    let html = note && `<p>${esc(note)}</p>`;
    if (gps) html = `<p class="pl__wait">${esc(L.steps[gps.step] || L.finding)}</p>`;
    else if (answer?.ok) {
      const near = answer.near || [];
      html = `<p class="pl__ok"><span aria-hidden="true">✓</span> ${esc(placeText(answer.loc, lang, P).line)}</p>
${answer.loc.c === "in" ? btn("news", L.news, "btn btn--go") : `<p>${esc(L.abroad)}</p>`}
<p>${esc(L.wrong)} ${btn("change", L.change, "pl__link")}</p>
${near.length ? `<p>${esc(L.near)}</p><div class="pl__btns">${near.map((n, i) => `<button type="button" class="btn" data-near="${i}">${esc(placeText(n, lang, P).line)}</button>`).join("")}</div>` : ""}`;
    } else if (answer) {
      const { why } = answer;
      const dev = device();
      html = `<p>${esc(L.why[why] || L.why.nopos)}</p>`;
      if (why === "off") html += `<ol>${L.off[dev].map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`;
      // an iPhone asks again only on a page that was loaded anew
      if (why === "off" && dev === "ios") html += btn("reload", L.reload);
      else if (why !== "none" && why !== "dismissed") html += btn("gps", T[lang].retry);
    }
    part.msg.innerHTML = html;
    part.gps.setAttribute("aria-disabled", String(!!gps));
    if (had) part.gps.focus();
  }

  // the place of today; a rough guess is asked, not told
  function drawNow() {
    if (!box) return;
    const loc = app.loc();
    const text = loc && placeText(loc, lang, P);
    part.now.textContent = text?.line && !loc.approx && !answer?.ok ? L.now(text.line) : "";
    part.ask.innerHTML = text?.short && loc.approx && !guessNo ? `<p>${esc(L.guess(text.short))}</p><div class="pl__btns">${btn("yes", L.yes, "btn btn--go")}${btn("change", L.change)}</div>` : "";
  }
  async function yes() {
    const loc = app.loc();
    const right = await names().then((m) => m.fixLoc(loc)).catch(() => loc);
    choose({ ...right, approx: false, by: "hand", at: Date.now() });
  }

  function choose(loc) {
    gps?.ctrl.abort(); // (a late answer of GPS must not take its place)
    gps = null;
    app.save(loc);
    opener = null; // (the focus goes to the top bar: there the new place is read out)
    close();
  }

  // ---------- the lists ----------
  async function names() {
    const m = await app.place();
    if (!m) throw new Error("no place.js");
    return m;
  }
  const pageStates = () => Object.entries(P?.states || {}).map(([s, n]) => ({ s, name: n[lang] || n.en })).sort((a, b) => a.name.localeCompare(b.name, lang));

  // Each of these gives one list: states → districts → towns and tehsils
  async function states() {
    P ||= await app.page();
    const all = P ? pageStates() : await (await names()).states(lang);
    return { items: all.map((st) => ({ name: st.name, open: districts(st) })) };
  }
  const districts = (st) => async () => {
    const all = await (await names()).districts(st.s, lang);
    if (all.length === 1) return towns(st, all[0], states, st.name)(); // (Delhi, Chandigarh …: one district is all of it)
    return { head: L.whichDistrict(st.name), up: states, items: [{ name: L.all(st.name), loc: wholeState(st.s) }, ...all.map((d) => ({ name: d.name, open: towns(st, d, districts(st), L.district(d.name)) }))] };
  };
  const towns = (st, d, before, name) => async () => ({
    head: L.whichTown(name),
    up: before,
    // (the town Chandigarh is the same as "All of Chandigarh")
    items: [{ name: L.all(name), loc: d.loc }, ...(await (await names()).places(st.s, d.d, lang)).filter((p) => p.name !== name)],
  });
  // what was typed: a PIN code or a name
  async function typedList() {
    const text = part.input.value.trim();
    const m = await names();
    const pin = pinDigits(text);
    if (pin && pin.length !== 6) return { note: L.pinSix };
    if (pin) {
      const { entries, guess } = await m.byPin(pin, lang);
      return { note: !entries.length ? L.pinNone : guess ? L.pinNear : "", items: entries };
    }
    const items = await m.suggest(text, lang);
    if (items.length) return { items, note: items[0].like && text.length > 3 ? L.alike : "" };
    return text.length < 2 ? here() : { note: L.notFound };
  }

  // the open list once more, after place.js was asked for again
  const again = async () => (await names()) && (part.input.value.trim() ? typedList() : here());

  // Draws a list as soon as it is there
  async function show(list) {
    const my = ++newest;
    const slow = setTimeout(() => my === newest && draw({ note: T[lang].loading }), 300);
    const v = await list().catch(onlyStates);
    clearTimeout(slow);
    if (my === newest) draw(v);
  }
  // it can't be loaded: a short text, and the page's own list, to choose only the state
  async function onlyStates() {
    P ||= await app.page();
    return { note: L.noList, retry: true, items: pageStates().map((st) => ({ name: st.name, loc: wholeState(st.s) })) };
  }
  function draw({ head = "", note = "", retry = false, items = [], up: before = null }) {
    rows = items;
    up = before;
    const had = part.lists.contains(D.activeElement);
    const row = (r, i) => `<li><button type="button" class="pl__row" data-row="${i}"><span><b>${markHit(r.name, r.hit)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</span>${r.open ? '<span class="pl__go" aria-hidden="true">›</span>' : ""}</button></li>`;
    part.lists.innerHTML = `${up ? `<div class="pl__head">${btn("up", `‹ ${L.back}`)}<h3 tabindex="-1">${esc(head)}</h3></div>` : ""}
${note ? `<p class="pl__note">${esc(note)} ${retry ? btn("retry", T[lang].retry) : ""}</p>` : ""}
<ul>${items.map(row).join("")}</ul>`;
    if (had) box.focus({ preventScroll: true });
    part.say.textContent = part.input.value ? [note, items.length && L.found(items.length)].filter(Boolean).join(" ") : "";
    room();
  }
  const rowEls = () => [...box.querySelectorAll(".pl__row")];
  // the next list, or the one before (then its tapped row is found again); the keyboard and the screen reader go with it
  async function go(list, name = "") {
    here = list;
    part.input.value = "";
    await show(list);
    if (!box || here !== list) return;
    if (part.body.scrollTop > boxTop()) part.body.scrollTop = boxTop();
    const row = name && rowEls().find((_, i) => rows[i].name === name);
    (row || box.querySelector(".pl__head h3") || box).focus({ preventScroll: true });
    if (row) row.scrollIntoView({ block: "center" });
  }

  function typed() {
    clearTimeout(typing);
    if (part.input.value.trim()) typing = setTimeout(() => show(typedList), 120);
    else show(here);
  }

  // ---------- taps and keys ----------
  const does = {
    close,
    gps: find,
    yes,
    change() {
      guessNo = true;
      drawNow();
      part.input.focus();
    },
    news() {
      const { loc } = answer;
      close();
      app.news(loc);
    },
    reload() {
      try {
        sessionStorage.setItem(AGAIN, "1");
      } catch {}
      location.reload();
    },
    up: () => go(up, trail.pop()),
    retry: () => show(again),
  };
  function tapped(e) {
    const b = e.target.closest("button");
    if (!b || twice()) return;
    const r = rows[b.dataset.row];
    if (r?.loc) choose(r.loc);
    else if (r) {
      trail.push(r.name);
      go(r.open);
    } else if (b.dataset.near) choose(answer.near[b.dataset.near]);
    else does[b.dataset.pl]?.();
  }
  async function key(e) {
    if (e.isComposing) return;
    if (e.key === "Escape") return close();
    const all = [part.input, ...rowEls()];
    const i = all.indexOf(D.activeElement);
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (i < 0) return;
    if (step) {
      e.preventDefault();
      all[i + step]?.focus();
    } else if (e.key === "Enter" && i === 0 && part.input.value.trim()) {
      // Enter in the box: to the first place found (a phone's keyboard goes away then); Enter again takes it
      e.preventDefault();
      clearTimeout(typing);
      await show(typedList);
      if (box) (rowEls()[0] || box).focus();
    }
  }

  // after "Reload the page and try again" (iPhones)
  function resume(from) {
    try {
      if (!sessionStorage.getItem(AGAIN)) return;
      sessionStorage.removeItem(AGAIN);
    } catch {
      return;
    }
    open(from, true);
  }
  return { open, resume };
}
