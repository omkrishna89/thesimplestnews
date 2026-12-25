// Settings in config/site.json that go into every page: Google Search Console's code and the simple-headlines Worker.
// And what the pages say about the reader's place.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HELP_PAGES } from "../scripts/lib/help-pages.mjs";
import { makePages } from "../scripts/lib/pages.mjs";
import { T } from "../src/assets/js/ui.js";

const make = (extra = {}) =>
  makePages({
    site: { name: { en: "The Simplest News", hi: "द सिंपलेस्ट न्यूज़" }, tagline: { en: "t", hi: "t" }, domain: "thesimplestnews.com", ...extra },
    groups: [],
    base: "",
    assets: { css: "/a.css", js: "/a.js" },
    siteUrl: "https://thesimplestnews.com",
  });
const html = (P) => P.page({ title: "Home", description: "d", path: "/" }, "<main></main>", "all");

test("pages: Search Console's code and the Worker's address, only when they are set and look right", () => {
  const on = html(make({ searchConsole: { verification: "AbC123_xyz-987654" }, rewrite: { url: "https://simple-headlines.someone.workers.dev" } }));
  assert.match(on, /<meta name="google-site-verification" content="AbC123_xyz-987654">/);
  assert.match(on, /<body [^>]*data-rewrite="https:\/\/simple-headlines\.someone\.workers\.dev"/);

  const off = html(make({ searchConsole: { verification: "" }, rewrite: { url: "" } }));
  assert.doesNotMatch(off, /google-site-verification|data-rewrite/);

  const bad = html(make({ searchConsole: { verification: '"><script>' }, rewrite: { url: "http://not-https.example" } }));
  assert.doesNotMatch(bad, /google-site-verification|data-rewrite|<script>"/, "a wrong value is left out");
});

test("pages: the button of the reader's place opens a panel", () => {
  assert.match(html(make()), /<button type="button" class="hd__loc" data-loc-chip aria-haspopup="dialog" hidden>/);
});

test("Privacy and About: the phone finds the place itself, and who made the maps", () => {
  const pages = HELP_PAGES({ domain: "thesimplestnews.com", email: "a@example.com" });
  const privacy = pages.find((p) => p.slug === "privacy");
  assert.match(privacy.en, /Your exact position is not sent to anybody and is not stored/);
  assert.match(privacy.hi, /आपकी सही जगह किसी को नहीं भेजी जाती और कहीं सेव नहीं होती/);
  for (const lang of ["hi", "en"]) {
    assert.ok(privacy[lang].includes(`“${T[lang].place.gps}”`), "the button has the same name as in the panel");
    assert.match(privacy[lang], /BigDataCloud/, "the rough guess from the internet address");
    assert.doesNotMatch(privacy[lang], /Nominatim|coordinates|निर्देशांक/);
    const about = pages.find((p) => p.slug === "about")[lang];
    for (const from of ["Local Government Directory", "https://www.openstreetmap.org/copyright", "ODbL", "GeoNames", "CC BY 4.0", "India Post", "DataMeet", "Countries States Cities Database"]) assert.ok(about.includes(from), `${lang}: ${from}`);
  }
});
