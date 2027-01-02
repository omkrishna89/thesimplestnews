# The Simplest News — TheSimplestNews.com

Every news story in the **shortest, simplest words**, in **Hindi and English**, updated by itself every 30 minutes.
Each headline opens the story in **one short paragraph** (3–4 simple sentences, the important names and numbers in bold)
and short answers to **15 questions**: what, who, whom, whose, when, why, which, where, how, how many, how much, how long, how often, how far, how old.

It costs nothing to run:

- **Hosting:** GitHub Pages (free)
- **Robot that reads the news every 30 minutes:** GitHub Actions (free for public repositories)
- **AI that writes the short versions:** Google Gemini, free tier
- **You pay only for the domain** TheSimplestNews.com (about ₹800–1,200 a year)

---

## 1. What the website does

| Feature | How it works |
| --- | --- |
| News from many websites | 377 free news feeds: national (NDTV, The Hindu, ThePrint, India Today, BBC Hindi, Aaj Tak…), world, the groups, 10 states and **275 districts** (UP, Bihar, MP, Rajasthan, Delhi, Haryana, Jharkhand, Uttarakhand, Chhattisgarh, Himachal). List: `config/sources.json` |
| Shortest headline + one paragraph + 15 answers | Gemini reads the full article (only where the website's robots.txt allows) and writes both languages. **Paragraph:** 3–4 simple sentences that tell the story like a friend would: what happened, how it came to this, why it matters, what comes next. The key names and numbers are in bold. **Answers:** as few words as possible; what the story does not say is shown as "Not mentioned" / "जानकारी नहीं". **Simple words:** hard words are explained in brackets, and newspaper words that still slip in are swapped for everyday ones (`config/words-en.json`, `config/words-hi.json`). Stories written before 25 December 2026 have the older 9 answers and no paragraph |
| Fast on phones | The lists carry only headlines; a tap fetches the story's own small page (about 8 KB), so a list loads in half the data |
| "Where?" = the complete location | Always `[exact spot,] place (tehsil X, district Y), state, country`, e.g. **Sadar Hospital, Supaul (tehsil Supaul, district Supaul), Bihar, India** — in Hindi **जैदपुर (तहसील नवाबगंज, ज़िला बाराबंकी), उत्तर प्रदेश, भारत**. The website builds it from the place details Gemini gives with every story, so old and new stories look the same. A part that is not known is left out (the tehsil is never guessed), and so is the home district of the people in the news when it happened in another town: **Jaipur, Rajasthan, India**, not "Jaipur (district Nagaur)". News about a whole state, the whole country or several places keeps Gemini's words (**Bihar, India** · **Bihar and Jharkhand, India**); news from outside India has no tehsil or district (**Paris, France**). Code: `scripts/lib/answers.mjs` |
| 11 groups — and only these | Scams & Fraud (online, bank and UPI frauds, fake calls, digital arrest, job/loan/investment scams, big money scams and corruption), Startups, AI, Business, Stock Market, Politics, Govt Schemes, Bank & Money, Farming & Mandi, Tech & Mobiles, Science & Space. Every other story (cricket and sports, films, crime, accidents, weather, religion, jobs and exam results, health, schools and colleges, cars and bikes, gold and silver prices…) is left out, so all news fits in Gemini's free limit. **All scam and fraud news is only in Scams & Fraud** (not also in Bank & Money, Business…). List: `config/groups.json` |
| Sorting | In every run, Gemini first sorts the new headlines into the 11 groups (150 headlines in one request, so it costs little of the free limit), or "other" — those are left out and never written. A leader at a festival, temple or wedding, police raids, fires and accidents, meetings that decide nothing new, wishes and birthdays are "other" too. The 🔥 Trending topics are sorted the same way |
| Group buttons | One line of buttons; **More ▾** shows all of them, **Less ▴** one line again. Tap one group, then more: the news of **all picked groups** shows together (tap again to remove one, **Home** = all news). The reader's picks are remembered on their phone |
| A story's groups | The AI picks them when it writes the story. Before that: the groups it sorted the headline into; before sorting, the news feed's group and clear words in the headline (सेंसेक्स, IPO → Stocks…). Words: `config/words.json` |
| Stocks | On Stock Market there is one search bar, like on every page: while typing it also suggests stocks (Hindi or English, about 145 big companies, e.g. Reliance = रिलायंस). Tap a suggestion to follow that stock: then only news about the followed stocks shows, from Stock Market and Business (remembered as the reader's watchlist). **Enter** still searches the news |
| Area tabs on every group | District · State · Country · World. **World shows all news** (India’s and the rest of the world’s). When a district has fewer than 5 stories, its state's newest ones follow below them ("More from Rajasthan"). A nearly empty tab shows a link like "See 94 stories in Country →" |
| The reader's place | A tap on 📍 in the top bar opens the panel **Your place**: a **GPS** button; a box for the town, tehsil, district or **PIN code** (Hindi or English); and lists to tap (state → district → town). The phone finds the name of the place itself, with map files from our own site: the exact position is never sent anywhere, and only the names of state, district and town are kept, on the reader's phone. When GPS does not work, the panel says why and what to do. Until the reader has set a place, it is guessed from their internet connection and shown as a question ("Jaipur?"). Code: `src/assets/js/panel.js` (the panel), `src/assets/js/place.js` (finding places) |
| Search | The search box on Home (and 🔍 in the top bar of every page) looks through every story of the last 7 days, in both languages, with the same tabs, sort and day choices. If it finds little, it goes on through the **older days (up to 90)** by itself; else the button **Search older news** does that. Spellings are forgiven (janata = janta, bharatiya = bhartiya, हिन्दी = हिंदी, कॉकरोच = कोकरोच) and small typing mistakes too; rare words count most (a common word like "party" may be missing); short forms work both ways (Cockroach Janta Party = CJP). Code: `src/assets/js/search.js` |
| News from the whole internet | A search also looks through news websites worldwide (the free **GDELT Project**, 10–20 seconds) and the topic's news links from Google Trends. That news joins the same list, mixed in by time (Google Trends gives no time: news that our robot has not read either has none, and stands below our stories of the last 12 hours), in the same short simple form: its headline is written again by AI (Hindi view: simple Hindi), and a tap writes its paragraph and 15 answers from the article right then: they appear part by part, the first sentence after 3–4 seconds, the whole story after about 10 (the website's link is at the bottom). A search in Hindi letters is turned into English words for this. The AI is Cloudflare's own free AI, through a free Cloudflare Worker (Step 10); it reads an article only where the website's robots.txt allows. At the end: a **Google News** button with the same words |
| 🔥 Trending | Only on Home, under the search box: what India searches on Google right now (Google Trends' free feed, every 30 minutes; Hindi and English topics, only the ones in our groups that find at least 3 of our stories, and no names of newspapers, languages or websites). Names are written properly (rajat patidar → **Rajat Patidar**, upi → **UPI**, ben vs mah → **Bengal vs Maharashtra**). One line; **More ▾** shows the rest. Tap a topic to search it: when one of its news links is a story of ours, our story is shown, not the link |
| Click a headline | 1st click: the paragraph and the 15 answers open right there (open as many as you like). 2nd click: closed again. The **Open news page** button at the bottom of an open story goes to its own page with **all sources** (before Gemini has written it: the news website) |
| The same news from several newspapers | **One story**, with the text and the time of the newest newspaper that tells this news well (not one that tells only a side of it, or only one sentence). The small line under the headline says how many others have it ("Mint · 2h ago · +2 more newspapers"); the open story has a link to each of them. A question that the shown newspaper leaves open is answered from another one, with its name: "79 years old (NDTV)". A new development (the arrest after the theft) is a story of its own |
| Hover 1 second (computer) / hold 1 second (phone) | A pop-up box with the paragraph and all the answers |
| Sort and day | Newest (default) · Big stories · Most important · Relevant (what this reader opens most) — and All days / Today / Yesterday / pick a day / pick dates (from … to), up to 90 days back. At the end of a list, **Older news** goes on with the days before the last 7, one day at a time |
| Page width | The news uses the full width. A right-hand column appears only for the side ad, once AdSense is on |
| Look | Dark by default, **Light** button next to हिंदी / English. The language follows the phone; the reader's choice is remembered |
| Ads | Google AdSense spots on every page (banner, in the lists, right-hand column, end of story) + Auto ads |
| Trust pages | About (with the editor, **Om Krishna, Founder & Editor**), **Editorial Policy** (how stories are chosen and written by AI, corrections, independence), Contact (grievance officer), Privacy Policy, Terms, Disclaimer. Every story page tells Google its author (The Simplest News Desk), publisher and editorial policy. Editor: `config/site.json` → `editor` |
| Corrections | A wrong story can be removed, get the right words in the place of wrong ones, be written again, or get a dated correction note at its top — see "Fix or remove a wrong story" below |
| Stories kept | **90 days.** The 7 newest days: every story, also the ones Gemini has not written (so the search finds a whole week). The days before: the written stories, in small compressed files that the reader's browser opens — in the lists, the search, the Stocks page and from links to old stories (see "Older days" in section 4). Gemini writes a story only in its first 36 hours; until then it shows "summary coming soon", after that just its headline and link |
| Search engines | Sitemaps for Google and Bing; after every update the new story pages are sent to Bing, Yahoo, Yandex and others through **IndexNow**, so they appear within minutes |
| Visitor statistics | Google Analytics, once its Measurement ID is in `config/site.json` (Step 9). It loads after the page, so reading is not slowed |

---

## 2. One-time setup (about 30 minutes)

### Step 1 — Turn on GitHub Pages
Repository → **Settings** → **Pages** → **Source: GitHub Actions**.

### Step 2 — Gemini key (free)
1. Open <https://aistudio.google.com/apikey> → **Create API key** → **Create API key in new project**
   (a new project has its own free daily limit, separate from IFC knowledge).
2. Copy the key.
3. Repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**
   → Name: `GEMINI_API_KEY` → Secret: paste the key → **Add secret**.

Without the key the site still works: stories show their original headline with "summary coming soon".

### Step 3 — Start it
Merge the pull request into `main`. The **Update news** run starts by itself (Actions tab). After 10–15 minutes the site is live at
`https://omkrishna89.github.io/thesimplestnews/` (the address follows the repository's name). From then on it updates every 30 minutes
once the timer of Step 8 is set up.

To run it by hand: **Actions** → **Update news** → **Run workflow**.

### Step 4 — Your own address TheSimplestNews.com
1. Buy `thesimplestnews.com` at any domain seller (Cloudflare, Namecheap, GoDaddy, Hostinger…). On 3 Nov 2026 it was still free.
2. At the seller, add these DNS records:

   | Type | Name / Host | Value |
   | --- | --- | --- |
   | A | `@` | `185.199.108.153` |
   | A | `@` | `185.199.109.153` |
   | A | `@` | `185.199.110.153` |
   | A | `@` | `185.199.111.153` |
   | CNAME | `www` | `omkrishna89.github.io` |

3. Repository → **Settings** → **Pages** → **Custom domain**: `thesimplestnews.com` → **Save**. When the check is green, tick **Enforce HTTPS**.
4. Run **Update news** once by hand (Step 3), so every link switches to the new address.

### Step 5 — Email contact@thesimplestnews.com
Most domain sellers forward email for free: create `contact@thesimplestnews.com` → forward to your Gmail.
The Contact page already shows this address.

### Step 6 — Google Search Console (free: proves the site is yours and gives Google the sitemaps)
1. Open <https://search.google.com/search-console> and sign in with your Gmail.
2. Top left, open the property menu → **Add property** → in the right-hand box (**URL prefix**) type `https://thesimplestnews.com/` → **Continue**.
3. Under "Other verification methods" open **HTML tag**. It shows `<meta name="google-site-verification" content="ABC…xyz" />`.
   Copy only the code between the quotes after `content=` (`ABC…xyz`).
4. On GitHub open `config/site.json` (pencil icon) and put the code in `"searchConsole": { … "verification": "ABC…xyz" }` → **Commit changes**.
   Then **Actions** → **Update news** → **Run workflow**, and wait until it is green (10–15 minutes).
5. Back in Search Console → **Verify** → "Ownership verified". Keep the code in `site.json`: Google checks it again from time to time.
6. Left menu **Sitemaps** → type `sitemap.xml` → **Submit**; then `news-sitemap.xml` → **Submit**. "Success" can take a day.
7. Optional, Bing too: <https://www.bing.com/webmasters> → sign in → **Import** from Google Search Console (no code needed).

### Step 6b — Google News
Google News now finds news websites by itself: there is **no "submit" button** any more. The site already does what helps — a
Google News sitemap (`news-sitemap.xml`, Step 6), news markup on every story page, and About, Contact and Privacy pages.
New websites usually wait weeks or months; keep the site updating every 30 minutes.
- To check: open <https://news.google.com> and search `thesimplestnews.com`.
- Once your stories show there, you can set the name, logo (`https://thesimplestnews.com/assets/img/icon-512.png`) and contact at
  <https://publishercenter.google.com> (same Gmail; Google may already have made the publication for you).

### Step 7 — Google AdSense (after the site has run for a couple of weeks on TheSimplestNews.com)
AdSense is free; Google pays you. It wants "valuable, original content", so a site of short summaries can be refused the first
time — Google then says why, and you can fix it and ask again. The About, Contact, Privacy Policy, Terms and Disclaimer pages it asks for are already on the site.
1. Open <https://adsense.google.com> → **Get started** → sign in with your Gmail → your site `thesimplestnews.com` → country **India** → accept the terms.
2. Fill in the payment profile (your name and address, so Google can pay you).
3. Your **publisher ID** (AdSense → **Account** → **Settings** → **Account information**) is already in `config/site.json` →
   `"adsense": { … "client": "ca-pub-3030782557899421" }`. It puts the AdSense code on every page and makes `ads.txt` by itself.
4. Back in AdSense → **Sites** → `thesimplestnews.com` → tick that the code is placed → **Request review**. It takes a few days to a few weeks; Google emails you.
5. After approval: **Ads** → **By ad unit** → make 4 **Display ads** and put their ids in `"slots"`: `top`, `infeed`, `side`, `story`
   (Auto ads already work without them). Spots without an id stay hidden. Add `?ads=preview` to any page address to see where the ads go.
6. When you have earned about $10, Google posts a PIN to your address: type it in AdSense so payments can start.

### Step 8 — The 30-minute timer (free, cron-job.org)
GitHub's own timer often starts hours late, or not at all. A free outside timer presses **Run workflow** every 30 minutes instead
(GitHub's timer stays as a backup; a backup run right after another run skips the news step, to save Gemini's free limit).

1. **A GitHub key that can only press "Run workflow":** open <https://github.com/settings/personal-access-tokens/new>
   - Token name: `cron-job timer` · Expiration: **No expiration** (or the longest you can pick)
   - Repository access: **Only select repositories** → `omkrishna89/thesimplestnews`
   - Permissions → **Actions: Read and write** (nothing else)
   - **Generate token** and copy it (starts with `github_pat_`). Keep it secret.
2. **The timer:** sign up at <https://console.cron-job.org/signup> → **CREATE CRONJOB**
   - COMMON: Title `The Simplest News update` · URL
     `https://api.github.com/repos/omkrishna89/thesimplestnews/actions/workflows/update.yml/dispatches` · Schedule **Every 30 minutes**
   - ADVANCED: Request method **POST** · Headers `Accept` = `application/vnd.github+json` and `Authorization` = `Bearer github_pat_…` (your key)
     · Request body `{"ref":"main"}`. (No `X-GitHub-Api-Version` header: GitHub then uses its current default version, so the timer
     keeps working when an old version is switched off — version 2022-11-28 announces its end for 10 March 2028.)
   - **TEST RUN** → it should answer **204**; then **CREATE**. A new **Update news** run appears on the Actions tab.
3. If the key ever expires, make a new one (point 1) and paste it into the `Authorization` header.

### Step 9 — Visitor statistics (Google Analytics, free)
1. <https://analytics.google.com> → **Start measuring** → account `The Simplest News` → property `TheSimplestNews.com`
   (time zone India, currency ₹) → business details → **Create** → platform **Web** → `thesimplestnews.com` → **Create stream**.
2. Copy the **Measurement ID** (`G-…`), open `config/site.json` on GitHub (pencil icon) and put it in `"analytics": { "ga4": "G-…" }` → **Commit changes**.
   The Privacy Policy page then explains Google Analytics by itself. Reports: <https://analytics.google.com> → **Reports** (live readers under **Realtime**).

### Step 10 — News from the whole internet in simple words (free Cloudflare Worker)
News from other websites in the search results comes with those websites' own long headlines. A small free program on
Cloudflare (a "Worker", `worker/rewrite.js`) lets AI write each headline in the shortest, simplest words, and the story's
paragraph and 15 answers when a reader opens it. It uses Cloudflare's own free AI, so the site's own stories are not slowed down.
Your Gemini key stays secret inside Cloudflare. No card is needed; Cloudflare's free plan allows 100,000 Worker requests a day.
The Worker only works for thesimplestnews.com.
1. Sign up: <https://dash.cloudflare.com/sign-up> → email + password → confirm the email.
2. Left menu **Workers & Pages** (it may be under **Compute**) → **Create application** → **Start with Hello World!** → Worker name
   `simple-headlines` → **Deploy**. (The first time, Cloudflare asks you to pick your free `….workers.dev` name.)
3. **Edit code** → in the code box select everything (Ctrl+A) and delete it → open
   <https://github.com/omkrishna89/thesimplestnews/blob/main/worker/rewrite.js> → **Copy raw file** (the two-squares button above the code)
   → paste into Cloudflare → **Deploy**.
4. Back on the Worker's page → **Settings** → **Variables and Secrets** → **+ Add** → Type **Secret** · Variable name `GEMINI_API_KEY` ·
   Value: your Gemini key (the same one as on GitHub; copy it again at <https://aistudio.google.com/apikey>) → **Deploy**.
   Then Cloudflare's own free AI: **Settings** → **Bindings** → **+ Add binding** → **Workers AI** → Variable name `AI` → **Add binding**.
5. Open the Worker's address (on its page, like `https://simple-headlines.yourname.workers.dev`). It should say
   **✅ The Simplest News headline writer works.**, with "Cloudflare AI (first): on" and "Google Gemma (backup): on". If it shows ❌ or "off",
   it says what is missing.
6. Put the address in `config/site.json` on GitHub → `"rewrite": { … "url": "https://simple-headlines.yourname.workers.dev" }` →
   **Commit changes**, then run **Update news** once. Search something on the site: the other websites' headlines turn simple after a few seconds.

The Worker asks **Cloudflare's own free AI** first (a free daily allowance of "neurons"), and Google's free **Gemma** only as a backup:
- **Headlines and search words:** Google's Gemma 4 26B on Cloudflare (1 to 3 seconds for 10 headlines; about 1 neuron a headline), then
  Mistral Small 3.1 (and SEA-LION, while one of the two rests). Many headlines go in questions of 10, all at the same time. After 7
  seconds without an answer the next model is asked (at most 3 for a question). A model that is busy or fails rests for 10 minutes, a slow
  one after its second late answer in a row. When nobody answers, the website asks once more after a minute. (Until 2 January 2027 Mistral was the first: it changed the
  meaning of about 18 of 100 headlines, Gemma 4 with the new rules of about 4.)
- **Paragraph and answers of a story:** the same models (good simple Hindi, about 45 neurons a story). The page shows each part as soon as it is written. If nothing comes within 9 seconds, the next model is asked.

To choose the models yourself, add plain-text variables in **Settings** → **Variables and Secrets**:
`AI_MODEL` (Cloudflare's, e.g. `@cf/meta/llama-4-scout-17b-16e-instruct`) and `GEMMA_MODEL` (Google's) — several separated by commas.
**When `worker/rewrite.js` changes:** Claude deploys it through Cloudflare's API, with an API token ("Edit Cloudflare Workers",
saved only in Claude's private environment "The Simplest News"; delete it anytime at <https://dash.cloudflare.com/profile/api-tokens>).
By hand: open the Worker → **Edit code** → Ctrl+A → paste the new file (step 3) → **Deploy**.
Each answer of the Worker lists the models it asked and how long each took ("tried"), to check its speed.

---

## 3. Changing things

All settings are plain files in `config/`. Edit them on GitHub (pencil icon) and **Commit** — the site rebuilds by itself.

| File | What it holds |
| --- | --- |
| `config/site.json` | Name, address, email, AdSense ids, Google Analytics id, Search Console code, the simple-headlines Worker's address, IndexNow key, how many days to keep (`keepDays`, `oldDays`, `maxSiteMB`), Gemini settings |
| `config/groups.json` | The 11 news groups (name in Hindi/English, icon) |
| `config/words.json` | Clear words that put a story into a group before the AI has written it |
| `config/words-en.json`, `config/words-hi.json` | Newspaper words and the everyday words the site writes instead (nabbed → caught, सर्वोच्च न्यायालय → सुप्रीम कोर्ट), one pair a line, used from top to bottom. In the Hindi table, a name in «» stands for a part that many pairs share; these parts are at the top |
| `config/stocks.json` | Companies the Stocks box suggests (Hindi and English names, and the words that find their news) |
| `config/sources.json` | All news feeds. `level`: country, world, state or district |
| `config/places.json` | States, all districts (Hindi and English names) and their other spellings (e.g. Allahabad = Prayagraj) |
| `config/countries.json` | Hindi names of countries, for the "Where?" answer and the place under the headline of news from outside India |
| `config/corrections.json` | Wrong stories: removed, corrected, written again, or with a correction note (see below) |

To check that all feeds still work: `node scripts/check-feeds.mjs` (see section 5).

### Fix or remove a wrong story
1. Open the story's own page on the site and copy its address, e.g. `https://thesimplestnews.com/story/96665c1da439/`.
2. On GitHub open `config/corrections.json` → pencil icon.
3. Between the `[` and `]` after `"list":`, add one line per story (put a comma between two lines):
   - **Remove it** from the whole site, with the reports of all the newspapers that it combines (new reports of the same
     news stay away, too, when the robot recognises them):
     `{ "story": "https://thesimplestnews.com/story/96665c1da439/", "remove": true, "date": "17 Nov 2026" }`
   - **Or put the right words in the place of wrong ones**, everywhere in the story (first the wrong words exactly as they
     stand there, then the right ones; one pair for English and one for Hindi):
     `{ "story": "https://thesimplestnews.com/story/96665c1da439/", "change": { "Lucknow": "Barabanki", "लखनऊ": "बाराबंकी" }, "date": "17 Nov 2026" }`
   - **Or have it written again** by Gemini, when the whole text is wrong. The story keeps its old text until the new one is
     there, mostly with the next update (the robot notes in its database, `followed`, what it has done). For one more new text
     later, change the date:
     `{ "story": "https://thesimplestnews.com/story/96665c1da439/", "again": true, "date": "17 Nov 2026" }`
   - **Or add a correction note** at the top of the story, in both languages (also together with `"change"` or `"again"`):
     `{ "story": "https://thesimplestnews.com/story/96665c1da439/", "note_en": "The district is Barabanki, not Lucknow.", "note_hi": "ज़िला बाराबंकी है, लखनऊ नहीं।", "date": "17 Nov 2026" }`
4. **Commit changes.** The site changes with the next update (within 30 minutes), or run **Update news** by hand.
   If the file has a typing mistake (like a missing comma), the site keeps working without the corrections and the run's log says so.

All of this also works for stories that are more than 7 days old (their address looks like `https://thesimplestnews.com/old/?s=96665c1da439`),
but the robot no longer writes them: `"again"` removes such a story. An older story that was removed is gone for good: taking
the line out again does not bring it back.

### Where the reader is
A tap on 📍 in the top bar opens the panel **Your place**. There are three ways, and none of them sends a position anywhere:
- **GPS:** the browser asks once for permission. The phone then looks up its position itself, in small map files of our own site
  (`src/assets/geo/map/`: one file for each square of about 100 km, about 7 KB; a phone loads only the square it is in, near its
  edge also the next one). They know today's districts and about 6,000 tehsils. When the position is rough or near a border,
  the neighbouring districts are offered too ("Or here?").
- **Typing:** a few letters of a town, tehsil, district or state in Hindi or English, also misspelled or an old name
  (Allahabad → Prayagraj), or a PIN code. The lists know 9,900 tehsils and towns and 19,572 PIN codes
  (`names/`: one file for each first letter, `pin/`: one for each first digit, 1–19 KB).
- **Lists to tap:** state → district → town.

Until the reader has set a place, their town is guessed from their internet address (BigDataCloud; no position is sent) and shown
as a question ("Jaipur?"). Only the names of state, district and town are kept, on the reader's own phone.

**One list of districts:** `config/places.json` → `districts` holds all districts of today. Its short names (`gautam-buddh-nagar`)
are used for the news, the page addresses and the reader's place, so never change one; the Hindi and English names beside it can be
changed. `districtAlias` holds other spellings and old names. A district shows up under two names? Add a line there: the stories
already saved are put right by themselves, and the old page address leads to the new page.

**When a new district comes, or once or twice a year:**
1. Add it to `districts` in `config/places.json` (and, under `moved`, the tehsils and towns it got from old districts). When `moved`
   has changed, raise `PLACE_V` in `src/assets/js/app.js` by one: every phone then repairs its reader's saved place once more.
2. Download the free lists and maps named at the top of `scripts/tools/geo.mjs` (about 500 MB, no account; not into this repository).
   Put the robot's database (branch `data`, file `db.json.gz`) into the folder `.data`: hundreds of Hindi names come from it.
3. `node scripts/tools/geo.mjs <folder with the downloads>` (Node.js 22.15 or newer, about 6 GB of memory, 2 minutes).
   It stops and names the districts it does not know yet.
4. `npm test`, then commit `src/assets/geo/`.

A wrong or missing name of a town: `scripts/tools/geo/by-hand.json`, then steps 2 to 4.

The sources must be named (page "About us" and `src/assets/geo/*/LICENSE.txt`); our files made from them are under the ODbL too.
The borders are only good for finding a district's name: never draw them as a map.

---

## 4. Good to know

- **Gemini's free limit:** a number of requests a day (about 500; Google changes it and doesn't publish it, so the robot
  learns it). Google's day starts at midnight in California (1:30 pm India time). The limit is **spread over the whole day**:
  each run uses only its share of what is left, so the Indian morning gets short summaries too. Each run first sorts the
  new headlines (1–4 requests), then writes 12 stories per request. The 24 biggest stories go first; the rest is shared out
  so every group, every state and every state's districts get some (never more than 4 from one news feed). If Google is
  busy ("high demand"), the robot waits 1, 2 and 3 minutes and tries again; sorting then uses smaller requests
  (50 headlines). If Gemini still doesn't answer, or its free limit for today is used up, **Cloudflare's free AI** helps
  (through the site's Worker, signed with the Gemini key — no extra key needed): it sorts the headlines, and Google's
  **Gemma 4** there writes the stories, 2 a request, at most 6 requests a run. Cloudflare's
  free allowance (10,000 "neurons" a day, from 5:30 am India time) is shared with the site's visitors, so the robot uses
  only **half**, and sorting at most a fifth of that half (about 500 headlines and 85 stories a day; `db.cfUse` counts it).
  Gemini thinks before it writes (`gemini` → `think`): slower, but simpler words, and sentences and answers that fit. If Google
  refuses a request because of one odd story, the robot asks again with half of the stories until it has found that one, and leaves only it out.
  Each run leaves a short note in the database (`db.runLog`: Gemini's tries, stories written, `cfWrote` by Cloudflare, and
  Google's own words when it stops for the day). The log shows the tokens each run used — what a paid plan would charge.
  Settings: `config/site.json` → `gemini` and `rewrite`.
- **Feeds that don't answer:** the server of Dainik Bhaskar refuses about 3 of 4 requests since 27 December 2026. A feed that answered
  during the last day is asked again in the next run, and when it has been silent for 70 minutes, a second time in the same run (that
  makes a run at most a minute longer). After a whole day without an answer, or when a server says "too many requests", the robot asks
  less and less often, up to once in 6 hours. When 12 feeds of one server give no answer in time, its other feeds wait for the next run.
  In the log: "[feeds]".
- **What belongs to Govt Schemes:** only news about what people can get from the government (money, help, a house, a loan, cheaper power)
  and how to get it. Since 2 January 2027 Gemini has this clearer rule; the stories that were in this group before are sorted again once,
  a few in every run (`db.resort` in the database; in the log: "[sort]").
- **The same news from several newspapers:** every report is written like any other story (only one with nearly the same title in the
  same newspaper is not, unless it is about another district, or came out on another day with other numbers in its title). At the end of
  a run the robot compares the new ones with all reports of the two days before: first their words, Hindi and English
  (`scripts/lib/same.mjs`, no AI); then Google's model `gemini-3.1-flash-lite` gets small groups of stories that are alike (also from
  two districts, when only the places differ) and says which of them tell the same news and which are the next step of the matter. It
  gets at most 50 reports at a time and shall think only a little: with more reports, or much thinking, its answers are worse. A story
  is never taken apart again, so one answer is not enough: two stories become one when **two answers agree** (nearly the same words
  count as one answer) and fewer say the opposite. Big news is asked about again and again, and Gemini changes its mind: three answers
  are enough, also against more others, when the reports of both stories came out side by side and not one after the other.
  That model has a free limit of its own, about 240 of its 500 requests a day are needed (most of the others go to the second
  reading, see "Wrong details"), and the main model's requests stay for writing (`config/site.json` → `gemini` → `judges`,
  `judgeRequests`). When it can't answer, the main model is asked about the new stories, within its share of the run.
  Reports of the same news become one story (`scripts/lib/join.mjs`): it keeps the address of the first one, and the addresses of the
  others lead to it. It shows the newest report that tells the news well: one whose text and headline are like those of the others. One
  that tells the news from the side ("Noorpur gets national recognition", about the Prime Minister's rally), or in only one or two
  sentences, is shown only when it is many hours newer. Of prices, markets and the weather it is simply the newest report. The report
  that is most like the shown one answers the questions that it leaves open ("When?" rather one that names a date, "Where?" not one
  from another country).
  The search, the State and District tabs and the Stocks box find it by what any of its reports says. Prices, markets and the weather of
  two different days ("When?") are never one story. When Google doesn't answer at all, only those are joined whose words leave no doubt;
  the others wait for the next run. (One odd story that Google refuses to read, or never gives a readable answer about, is found by asking
  with half of the groups; its words alone decide.)
  A story with a correction note (below) is never joined. A new report of news that the editor has removed is hidden, too, also when
  Google says only in a later run that it is the same news (its address leads to the removed story, if the editor ever takes the
  removal back).
  In the log: "[join]"; in `db.runLog`: `joined`, `left` (reports of another day that left their story), `joinReq` (requests to both
  models, answered or not), `joinWait` (stories that wait for an answer), `joinErr` (why the last question got none).
- **Letters of the wrong language:** Gemini sometimes leaves an answer of the Hindi version in English ("Constitution of India"),
  an English word in a Hindi sentence ("bus मालिकों"), or mixes two alphabets in one word ("रामayan"). At the end of a run
  Cloudflare's free AI writes these few texts again
  (`scripts/lib/letters.mjs`; 40 texts ≈ 35 neurons of the robot's half). A new text is taken only when its letters, length,
  numbers and, in English texts, names fit; everything else stays as it was, and no story is asked more than twice. A name in an
  English text ("Shashi थरूर praises …") needs no AI when the same story spells it elsewhere: the robot takes that spelling ("Shashi
  Tharoor"), also when the English headline has another name than the Hindi one. Stories written earlier are repaired in the last hour
  of Cloudflare's day (4:30–5:30 am India time), with what is then left of the robot's half.
- **Small slips** need no AI: the robot takes parts of a web page's code, stray and doubled words out of every new story, writes "₹100"
  instead of "Rs 100" and the right "a" or "an", and puts words right that are always wrong ("जागरुक", "सउदी"; the list is in
  `scripts/lib/spelling.mjs`). Together with the repairs of amounts and of answers that don't fit their question (`scripts/lib/answers.mjs`)
  they are in `scripts/lib/repair.mjs`. Stories that are saved already, and the older days, get these repairs once; after an
  improvement, a higher `TEXT_CHECK` in that file lets the robot look through all of them once more.
- **The day in "When?"** needs no AI either: "Monday, 30 December" loses its weekday when that day was a Wednesday. When the newspaper
  itself names only the weekday, the weekday is right, and the robot counts the date again. And when the headline
  names a coming day ("to protest on 19 Jan"), that day is the answer, not the one on which it was announced.
- **Broken Hindi:** about once in 150 answers Gemini's Hindi comes back damaged in all or many of its stories ("अमेरीकी रश्रश्ट्रपति").
  The robot compares every answer with the words of a whole week of headlines, of the article itself and of the English version
  (`scripts/lib/spelling.mjs`, no AI, free). When many words are known to nobody, the answer is not used and Gemini is asked for the
  same stories once more; when that keeps happening, Cloudflare's free AI writes. Stories that were saved with broken Hindi before this
  was checked are shown in English only, until Gemini has written them again (in the older days, where that is not possible any more,
  they stay in English), or with the text of another newspaper that tells the same news. A single damaged word ("राजास्थान") is
  replaced by the article's own word when that is nearly the same.
- **Hindi names of places:** a district's name comes from the official list, a town's name is the one most stories write. Other spellings
  of it, and garbled names that no news website writes ("कन्नामयंल" for Kanayannur), are replaced in the stories.
  In the log: "the Hindi of this answer … is broken", "damaged words put right" (each with its story's id) and "learned Hindi names";
  in `db.runLog`: `broken`, `words`.
- **Wrong amounts:** in about 1 of 100 stories with big amounts Gemini makes one of them 10 or 100 times too big or too small in one of
  the two languages ("30 लाख" became "30 million"). The robot compares both versions, sentence by sentence, with the article
  (`scripts/lib/amounts.mjs`, no AI): when the article agrees with only one of them, the other one is put right (or when two others agree:
  the same amount in brackets, another sentence, the price of the currency). A currency that got lost in Hindi comes back ("4 करोड़ का
  फंड" for a "$40M fund"), and rupees that Gemini worked out itself with an old dollar price are taken away ("100 अरब डॉलर (करीब 8.3 लाख
  करोड़ रुपये)": 83 rupees for a dollar that costs more than 90). What nothing can decide ("7 करोड़" in Hindi and "7 million" in
  English), and a text that stops in the middle of a sentence, is written once more. In `db.runLog`: `amounts`.
- **Wrong details:** Gemini writes 12 stories at once. Sometimes it takes a name, an office, a number or a place that is not in the
  article, and very rarely it exchanges the texts of two stories. Four checks look for that:
  1. *Is the page about the headline?* Some pages have only "Checking your browser" or the text of another video. Then the robot takes
     the article that the page gives to search engines, or else the newspaper's own summary from its feed (`scripts/lib/article.mjs`).
  2. *Does the text belong to its headline?* When it fits another headline of the same request better, it is not used, and the next run
     asks for the story again (`scripts/lib/mixed.mjs`, no AI; in `db.runLog`: `mixed`).
  3. *Offices of politicians:* who is Chief Minister, Deputy Chief Minister … is learned from the headlines of the last days; a story that
     says something else is put right, in both languages (`scripts/lib/offices.mjs`, no AI).
  4. *A second reading:* `gemini-3.1-flash-lite`, the model that also compares the newspapers' reports, reads the new stories once more
     next to their articles, 9 a request, with the numbers and people that the article doesn't have marked (`scripts/lib/proof.mjs`). It
     must copy the article's words as a proof. The robot uses a correction only when that proof is really in the article, and when the new
     words bring no name or number that the article doesn't have (only an invented detail may go without a proof: nobody can copy what
     is not there). A text that is about something else is written again. Comparing reports
     comes first: the second reading gets only the requests that are left of this model's 500 a day, which is enough for most stories.
  In a test with 36 stories that had a mistake, the second reading found half of them: it makes mistakes rarer, it doesn't end them.
  In the log: "[proof]", with the changes, and the corrections that were not used and why (long lists are cut); in `db.runLog`: `proof` (stories read a second
  time) and `facts` (details put right).
- **Older days:** when a day is not one of the 7 newest any more, the robot saves its written stories in the branch **`old`** of this
  repository (one file a day, about 2 MB), and the website shows them from small compressed files (`/old/`). So the website gets one
  more day every day, until it has 90 days or is 900 MB big (`config/site.json` → `oldDays`, `maxSiteMB`); then the oldest day leaves.
  **Please don't delete the branch `old`:** the older days are only there. (After a mistake the next run puts it back, as long as GitHub
  still has its files.) A smaller `oldDays` deletes days from it for good, a smaller `maxSiteMB` only takes them off the website. The log
  of every **Update news** run says how big the site is and how many days it has.
- **GitHub Pages limits:** the site must stay under 1 GB (with 7 days of news it is about 520 MB, with 90 days about 700–880 MB), publishing
  it must take less than 10 minutes, and about 100 GB of visits a month. If the **deploy** part of a run takes more than 5 minutes, make
  `maxSiteMB` in `config/site.json` smaller, for example 700.
  If the site becomes very popular, move it to **Cloudflare Pages** (also free, no visit limit).
- **The 30-minute schedule:** cron-job.org (Step 8) starts the update every 30 minutes. GitHub's own timer is only a backup:
  it often starts late, and GitHub pauses it in repositories with no changes for 60 days (**Actions** → **Update news** → **Enable workflow**).
- **Copyright:** the site shows only its own short summary and a link to the original. Websites that ask robots to stay away
  (robots.txt) are not read. If a publisher asks for a story to be removed, delete it from the site and tell them.
- **Indian rules for digital news:** read the IT Rules 2021 (digital news publishers / news aggregators) and ask a lawyer
  whether you need to inform the Ministry of Information & Broadcasting and name a grievance officer. The Contact page already
  has a grievance section with your email.

---

## 5. For developers

Needs Node.js 20 or newer.

```sh
npm install
MOCK_AI=1 node scripts/update.mjs   # read the feeds (MOCK_AI: stand-in answers, no Gemini key needed)
node scripts/build.mjs              # build the site into _site/
npm start                           # preview at http://localhost:8080
npm test                            # tests
node scripts/check-feeds.mjs        # check every news feed
```

(`git clone --single-branch` leaves out the branches `data` and `old`, which are big. `node scripts/old.mjs get` before a build puts the older days on your test site.)

| Path | What it is |
| --- | --- |
| `scripts/update.mjs` | Reads feeds, reads articles, asks Gemini, keeps the 7 newest days (database: `.data/db.json.gz`, saved in the `data` branch) |
| `scripts/old.mjs` | The older days: `scripts/lib/old-store.mjs` saves them in the `old` branch, `old-files.mjs` and `old-site.mjs` make their compressed files for the website (`/old/`) |
| `scripts/build.mjs` | Makes every page and the data files the pages load (`/data/{hi,en}/…/{day}.json`) |
| `scripts/lib/` | Feed reader, article reader (robots.txt), Gemini, the answers (complete "Where?"), places, Google Trends, page templates |
| `worker/rewrite.js` | The free Cloudflare Worker that writes other websites' headlines and stories in simple words (Step 10) |
| `src/assets/js/app.js` | Everything in the browser: answers, pop-up, hold on phones, sort, days, tabs, language, light/dark |
| `src/assets/js/panel.js` | The panel "Your place" (GPS, typing, PIN code, lists to tap) |
| `src/assets/js/place.js` | Finds the reader's place: GPS position, typed names, PIN codes, lists to tap |
| `src/assets/geo/` | The data for it: map squares, names, PIN codes |
| `scripts/tools/geo.mjs` | Makes `src/assets/geo/` from free lists and maps (once or twice a year) |
| `src/assets/js/ui.js` | Shared by the build and the browser: labels in both languages and the HTML of a story |
| `src/assets/js/old.js` | Reads the older days in the browser (lists, search, stocks, one story); `old-page.js` shows an older story from its link (`404.html`) |
| `src/assets/css/style.css` | The look (dark and light) |
| `.github/workflows/update.yml` | Runs everything every 30 minutes and publishes to GitHub Pages |
