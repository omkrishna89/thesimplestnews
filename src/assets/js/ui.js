// Shared by the website build (Node) and the browser: words in both languages and the HTML of one story.
// Keep it free of browser-only code so the build can use it too.

export const LANGS = ["hi", "en"];

// "in the last 7 days" (n: how many), or the days the reader picked (n: a text, see onDays)
const inDays = {
  hi: (n) => (typeof n === "string" ? n : n > 1 ? `पिछले ${n} दिनों में` : "आज"),
  en: (n) => (typeof n === "string" ? n : n > 1 ? `in the last ${n} days` : "today"),
};

export const T = {
  hi: {
    q: ["क्या", "कौन", "किसे", "किसका", "कहां", "कब", "क्यों", "कौन-सा", "कैसे", "कितने", "कितना", "कितने समय तक", "कितनी बार", "कितनी दूर", "कितना पुराना"],
    tabs: { local: "आसपास", tehsil: "तहसील", district: "ज़िला", state: "राज्य", country: "देश", world: "दुनिया" },
    sort: { newest: "सबसे नई", big: "बड़ी खबरें", important: "सबसे ज़रूरी", relevant: "आपकी पसंद" },
    days: { all: "सारे दिन", today: "आज", yesterday: "कल", pick: "दिन चुनें…", range: "तारीखें चुनें…" },
    onDays: (a, b) => (a === b ? `${dayText(a, "hi")} को` : `${dayText(a, "hi")} से ${dayText(b, "hi")} तक`),
    older: "पुरानी खबरें",
    olderNone: (day) => `${dayText(day, "hi")} तक पीछे जाकर देखा, कोई खबर नहीं मिली।`,
    olderFail: "पुरानी खबरें नहीं खुल सकीं। इंटरनेट देखें और फिर कोशिश करें।",
    searchOlder: (n) => `पुरानी खबरों में भी खोजें (${n} दिन तक)`,
    sortLabel: "क्रम",
    dayLabel: "दिन",
    from: "से",
    to: "तक",
    moreGroups: "और ▾",
    lessGroups: "कम ▴",
    seeMore: (n, tab) => `${tab} में ${n} खबरें देखें →`,
    stockSearchPh: "खबर या शेयर खोजें, जैसे रिलायंस",
    correction: "सुधार",
    stockAdd: "जोड़ें",
    stockClear: "सब हटाएं",
    stockRemove: "हटाएं",
    stockOnly: "सिर्फ़ इन शेयरों की खबरें:",
    noStockNews: "इन शेयरों की कोई खबर अभी नहीं मिली। और नाम जोड़ें या बाद में देखें।",
    noStockNewsDays: (names, n) => `${inDays.hi(n)} ${names} की कोई खबर नहीं मिली। जैसे ही कोई खबर आएगी, यहां दिखेगी।`,
    search: "खोजें",
    searchPh: "खबर खोजें, जैसे: कॉकरोच जनता पार्टी",
    searchTitle: (q) => `“${q}” की खबरें`,
    searching: "खोज रहे हैं…",
    noResults: (q, n) => `${inDays.hi(n)} हमारी साइट पर “${q}” की कोई खबर नहीं मिली। दूसरे शब्द आज़माएं, या नीचे दूसरी वेबसाइटों की खबरें देखें।`,
    trending: "ट्रेंडिंग",
    oxWait: "पूरे इंटरनेट पर और खबरें खोज रहे हैं… इसमें 10–20 सेकंड लग सकते हैं।",
    oxFail: "इंटरनेट की खोज से अभी जवाब नहीं आया।",
    oxHindi: "पूरे इंटरनेट पर खोजने के लिए अंग्रेज़ी शब्द भी लिख सकते हैं, जैसे: cockroach janta party",
    oxCredit: (a) => `इंटरनेट की खबरें ${a} की मदद से मिलीं।`,
    oxSimpleWait: "✨ हेडलाइन आसान शब्दों में लिख रहे हैं…",
    oxSimpleBy: "✨ इंटरनेट की खबरें AI ने आसान शब्दों में लिखी हैं; पूरी खबर उसकी वेबसाइट पर है।",
    webWriting: "✨ यह खबर आसान शब्दों में लिख रहे हैं…",
    webNote: "✨ ये जवाब AI ने अभी उस वेबसाइट की खबर से लिखे हैं; गलती हो सकती है।",
    webFail: "अभी इसके जवाब नहीं लिखे जा सके। पूरी खबर वेबसाइट पर पढ़ें।",
    webCut: "आगे का हिस्सा अभी नहीं लिखा जा सका। पूरी खबर वेबसाइट पर पढ़ें।",
    openFail: "यह खबर अभी यहां नहीं खुल सकी। नीचे का बटन दबाकर इसका पेज खोलें।",
    retry: "फिर कोशिश करें",
    googleNews: (q) => `“${q}” की सारी खबरें Google News पर देखें ↗`,
    coming: "छोटा सार जल्द आएगा",
    readAt: "पूरी खबर पढ़ें:", // one newspaper
    readAll: "पूरी खबर पढ़ें:", // several
    sources: "सभी स्रोत",
    more: "और खबरें",
    share: "शेयर करें",
    copy: "लिंक कॉपी करें",
    copied: "कॉपी हो गया",
    light: "लाइट",
    dark: "डार्क",
    home: "होम",
    all: "सारी खबरें",
    big: "बड़ी खबर",
    empty: "अभी यहां कोई खबर नहीं है।",
    // the reader's place: the button in the top bar, the panel "Your place" (panel.js), the District and State tabs
    place: {
      set: "जगह?",
      title: "आपकी जगह",
      now: (p) => `अभी: ${p}`,
      change: "बदलें",
      district: (d) => `${d} जिला`,
      gps: "मेरी जगह ढूंढें (GPS)",
      or: "या लिखें, या नीचे से चुनें",
      box: "शहर, तहसील, जिला या पिन कोड",
      guess: (p) => `इंटरनेट से लगता है कि आप ${p} में हैं। क्या यह सही है?`,
      yes: "हां",
      // while GPS looks for the place
      finding: "आपकी जगह ढूंढ रहे हैं…",
      steps: {
        ask: "ब्राउज़र आपकी जगह पूछ रहा है। “अनुमति दें” दबाएं, फिर कुछ सेकंड रुकें।",
        askLong: "ब्राउज़र आपकी जगह पूछ रहा है। “अनुमति दें” दबाएं। कोई सवाल नहीं दिख रहा? तो नीचे अपनी जगह लिखें।",
        slow: "अभी ढूंढ रहे हैं। कमरे के अंदर ज़्यादा समय लग सकता है। आप नीचे अपनी जगह लिख भी सकते हैं।",
        place: "जगह मिल गई। अब उसका नाम देख रहे हैं…",
      },
      wrong: "सही नहीं?",
      near: "या यहां?",
      news: "यहां की खबरें देखें →",
      // why GPS did not find it, and what to do
      why: {
        off: "आपकी जगह नहीं मिल सकी। ये दो बातें देखें:",
        dismissed: "सवाल बिना जवाब के बंद हो गया। नीला बटन फिर से दबाएं और “अनुमति दें” चुनें।",
        nopos: "अभी आपकी जगह का पता नहीं चला। खिड़की के पास या बाहर जाकर फिर कोशिश करें, या नीचे अपनी जगह लिखें।",
        noanswer: "कोई जवाब नहीं आया। अगर यह पेज WhatsApp या Facebook जैसे किसी ऐप के अंदर खुला है, तो इसे Chrome या Safari में खोलें। या नीचे अपनी जगह लिखें।",
        none: "यह ब्राउज़र आपकी जगह पता नहीं कर सकता। नीचे अपनी जगह लिखें।",
        nomap: "नक्शा नहीं खुल सका। इंटरनेट देखें और फिर कोशिश करें।",
      },
      off: {
        android: [
          "फ़ोन में Location (जगह की जानकारी) चालू करें: स्क्रीन को ऊपर से नीचे खींचें और 📍 वाला बटन दबाएं।",
          "इस वेबसाइट को अनुमति दें: ऊपर वेबसाइट के पते के बाईं ओर का छोटा निशान दबाएं, फिर “अनुमतियां”, फिर “जगह की जानकारी”, फिर “अनुमति दें”।",
        ],
        ios: [
          "फ़ोन की Settings में “Privacy & Security”, फिर “Location Services” चालू करें। वहीं “Safari Websites” में “While Using the App” चुनें।",
          "Settings में “Apps”, फिर “Safari” (या अपना ब्राउज़र), फिर “Location” में “Ask” या “Allow” चुनें।",
        ],
        other: ["अपने कंप्यूटर या फ़ोन में Location चालू करें।", "इस वेबसाइट को Location की अनुमति दें: ऊपर वेबसाइट के पते के बाईं ओर का छोटा निशान दबाएं।"],
      },
      reload: "पेज फिर से खोलें और कोशिश करें",
      reloaded: "अब नीला बटन दबाएं और “अनुमति दें” चुनें।",
      // the lists for tapping (Delhi is "she" in Hindi)
      all: (p) => (p === "दिल्ली" ? `पूरी ${p}` : `पूरा ${p}`),
      back: "वापस",
      whichDistrict: (state) => `${state}: कौन-सा जिला?`,
      whichTown: (p) => `${p}: कौन-सा शहर या तहसील?`,
      // typing
      found: (n) => `${n} ${n === 1 ? "जगह मिली" : "जगहें मिलीं"}`,
      notFound: "यह नाम हमारी सूची में नहीं है। अपना पिन कोड, पास का शहर या अपना जिला लिखें।",
      alike: "क्या इनमें से कोई है? नहीं तो अपना पिन कोड या जिला लिखें।",
      pinSix: "पिन कोड में 6 अंक होते हैं।",
      pinNear: "यह पिन कोड हमारी सूची में नहीं है। आसपास की जगहें:",
      pinNone: "यह पिन कोड हमें नहीं मिला। अपने शहर या जिले का नाम लिखें।",
      noList: "जगहों की सूची नहीं खुल सकी। इंटरनेट देखें, या अभी सिर्फ़ अपना राज्य चुनें।",
      // the District and State tabs
      unknown: "हमें अभी आपकी जगह नहीं पता।",
      setYours: "अपनी जगह चुनें",
      noDistrict: "आपने अभी जिला नहीं चुना है।",
      setDistrict: "अपना जिला चुनें",
      world: "भारत से बाहर",
      abroad: "“ज़िला” और “राज्य” में भारत की जगहों की खबरें आती हैं।",
      setIndia: "भारत की कोई जगह चुनें",
      moreFrom: (state) => `${state} की और खबरें`,
    },
    openPage: "खबर का पेज खोलें",
    related: "ऐसी और खबरें",
    trailers: "नए ट्रेलर और गाने",
    trailer: "ट्रेलर",
    song: "गाना",
    updated: "अपडेट",
    ago: { now: "अभी", m: "मिनट पहले", h: "घंटे पहले", d: "दिन पहले" },
    alsoN: (n) => `+${n} और अखबार`,
    close: "बंद करें",
    loading: "लोड हो रहा है…",
    groups: "खबरों के समूह",
    menu: "मेन्यू",
    photo: "फ़ोटो",
    adLabel: "विज्ञापन",
  },
  en: {
    q: ["What", "Who", "Whom", "Whose", "Where", "When", "Why", "Which", "How", "How many", "How much", "How long", "How often", "How far", "How old"],
    tabs: { local: "Local", tehsil: "Tehsil", district: "District", state: "State", country: "Country", world: "World" },
    sort: { newest: "Newest", big: "Big stories", important: "Most important", relevant: "Relevant" },
    days: { all: "All days", today: "Today", yesterday: "Yesterday", pick: "Pick a day…", range: "Pick dates…" },
    onDays: (a, b) => (a === b ? `on ${dayText(a, "en")}` : `from ${dayText(a, "en")} to ${dayText(b, "en")}`),
    older: "Older news",
    olderNone: (day) => `Looked back to ${dayText(day, "en")}: no news found.`,
    olderFail: "The older news could not be loaded. Check your internet and try again.",
    searchOlder: (n) => `Search older news (up to ${n} days)`,
    sortLabel: "Sort",
    dayLabel: "Day",
    from: "From",
    to: "To",
    moreGroups: "More ▾",
    lessGroups: "Less ▴",
    seeMore: (n, tab) => `See ${n} stories in ${tab} →`,
    stockSearchPh: "Search news or a stock, e.g. Reliance",
    correction: "Correction",
    stockAdd: "Add",
    stockClear: "Clear all",
    stockRemove: "Remove",
    stockOnly: "Only news about:",
    noStockNews: "No news about these stocks yet. Add more names or check again later.",
    noStockNewsDays: (names, n) => `No news about ${names} ${inDays.en(n)}. It will show here as soon as there is some.`,
    search: "Search",
    searchPh: "Search news, e.g. cockroach janta party",
    searchTitle: (q) => `News about “${q}”`,
    searching: "Searching…",
    noResults: (q, n) => `No news about “${q}” on our site ${inDays.en(n)}. Try other words, or see other websites below.`,
    trending: "Trending",
    oxWait: "Searching the whole internet for more news… this can take 10–20 seconds.",
    oxFail: "The internet search did not answer just now.",
    oxHindi: "To search the whole internet, you can also type English words, e.g. cockroach janta party",
    oxCredit: (a) => `News from the internet found with the help of ${a}.`,
    oxSimpleWait: "✨ Writing the headlines in simple words…",
    oxSimpleBy: "✨ News from the internet is written in simple words by AI; the full story is on its website.",
    webWriting: "✨ Writing this news in simple words…",
    webNote: "✨ These answers were just written by AI from that website's story; it can make mistakes.",
    webFail: "The answers could not be written just now. Read the full story on the website.",
    webCut: "The rest could not be written just now. Read the full story on the website.",
    openFail: "This story could not open here just now. Use the button below to open its page.",
    retry: "Try again",
    googleNews: (q) => `See all news about “${q}” on Google News ↗`,
    coming: "Short summary coming soon",
    readAt: "Read the full story:",
    readAll: "Read the full news:",
    sources: "All sources",
    more: "More news",
    share: "Share",
    copy: "Copy link",
    copied: "Copied",
    light: "Light",
    dark: "Dark",
    home: "Home",
    all: "All news",
    big: "Big story",
    empty: "No news here yet.",
    place: {
      set: "Place?",
      title: "Your place",
      now: (p) => `Now: ${p}`,
      change: "Change",
      district: (d) => `${d} district`,
      gps: "Find my place (GPS)",
      or: "or type or tap it",
      box: "Town, tehsil, district or PIN code",
      guess: (p) => `Your internet connection seems to be in ${p}. Is that right?`,
      yes: "Yes",
      finding: "Finding your place…",
      steps: {
        ask: "Your browser is asking for your location. Press “Allow”, then wait a few seconds.",
        askLong: "Your browser is asking for your location. Press “Allow”. Do you see no question? Then type your place below.",
        slow: "Still looking. Inside a building this can take longer. You can also type your place below.",
        place: "Got it. Now looking up the name of the place…",
      },
      wrong: "Not right?",
      near: "Or here?",
      news: "See the news from here →",
      why: {
        off: "We could not get your location. Please check two things:",
        dismissed: "The question was closed without an answer. Tap the blue button again and press “Allow”.",
        nopos: "Your position could not be found just now. Go near a window or outside and try again, or type your place below.",
        noanswer: "No answer came. If this page is open inside another app (like WhatsApp or Facebook), open it in Chrome or Safari. Or type your place below.",
        none: "This browser cannot find your place. Please type it below.",
        nomap: "The map could not be loaded. Check your internet and try again.",
      },
      off: {
        android: [
          "Switch on Location on your phone: pull down from the top of the screen and tap the 📍 button.",
          "Allow it for this website: tap the small icon on the left of the web address, then “Permissions”, then “Location”, then “Allow”.",
        ],
        ios: [
          "In your phone's Settings, open “Privacy & Security”, then “Location Services”, and switch it on. There, open “Safari Websites” and choose “While Using the App”.",
          "In Settings, open “Apps”, then “Safari” (or your browser), then “Location”, and choose “Ask” or “Allow”.",
        ],
        other: ["Switch on Location on your computer or phone.", "Allow Location for this website: click the small icon on the left of the web address."],
      },
      reload: "Reload the page and try again",
      reloaded: "Now tap the blue button and press “Allow”.",
      all: (p) => `All of ${p}`,
      back: "Back",
      whichDistrict: (state) => `${state}: which district?`,
      whichTown: (p) => `${p}: which town or tehsil?`,
      found: (n) => `${n} ${n === 1 ? "place" : "places"} found`,
      notFound: "Not in our list. Type your PIN code, or the nearest town or your district.",
      alike: "Is it one of these? If not, type your PIN code or your district.",
      pinSix: "A PIN code has 6 digits.",
      pinNear: "This PIN code is not in our list. Nearby:",
      pinNone: "We don't know this PIN code. Type your town or district.",
      noList: "The list of places could not be loaded. Check your internet, or choose only your state for now.",
      unknown: "We don't know your place yet.",
      setYours: "Set your place",
      noDistrict: "You have not chosen a district yet.",
      setDistrict: "Choose your district",
      world: "Outside India",
      abroad: "District and State show news from places in India.",
      setIndia: "Choose a place in India",
      moreFrom: (state) => `More from ${state}`,
    },
    openPage: "Open the news page",
    related: "More like this",
    trailers: "New trailers & songs",
    trailer: "Trailer",
    song: "Song",
    updated: "Updated",
    ago: { now: "just now", m: "min ago", h: "h ago", d: "d ago" },
    alsoN: (n) => `+${n} more newspaper${n === 1 ? "" : "s"}`,
    close: "Close",
    loading: "Loading…",
    groups: "News groups",
    menu: "Menu",
    photo: "Photo",
    adLabel: "Advertisement",
  },
};

// Simple slug from an English or Hindi place name: "Lucknow District" -> "lucknow".
// The build and the browser must use exactly this, so news and the reader's GPS place match.
export function slug(s = "") {
  return String(s)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(district|distt|dist|tehsil|tahsil|taluka|taluk|subdivision|sub-division|block|division|city|nagar nigam|municipal corporation)\b/g, " ")
    .replace(/[^a-z0-9\u0900-\u097f]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Any spelling of a district -> its key in the site's list (P = /data/districts.json); "" when the state has no such district
export function districtKey(P, s, name) {
  const alias = P.alias[s] || {};
  const k = alias["*"] ?? alias[slug(name)] ?? slug(name);
  return P.names[`${s}/${k}`] ? k : "";
}

// The file with the news about one company: "M&M" -> "m-m" (build and browser must agree)
export const stockFile = (symbol) => String(symbol).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// The AI writes a story only in its first 36 hours; older stories stay as they are (headline + link), and
// must not say "summary coming soon".
export const AI_HOURS = 36;
const young = (item, now = Date.now()) => !item.t || now - item.t * 1000 < AI_HOURS * 3600e3;

// The area tabs. World = all news: India's and the rest of the world's.
export const TABS = ["district", "state", "country", "world"];
export const PLACE_TABS = new Set(["district", "state"]);

export const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const TZ = "Asia/Kolkata";
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
export const istDay = (ms) => dayFmt.format(new Date(ms));

// "18 दिसंबर", "18 December" (t: a time, or a day like "2026-12-18")
const dayText = (t, lang) => new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { timeZone: TZ, day: "numeric", month: "long" }).format(new Date(t));

export function ago(sec, lang, now = Date.now()) {
  const L = T[lang].ago;
  const m = Math.max(0, Math.round((now - sec * 1000) / 60000));
  if (m < 2) return L.now;
  if (m < 60) return `${m} ${L.m}`;
  const h = Math.round(m / 60);
  if (h < 24) return lang === "en" ? `${h}${L.h}` : `${h} ${L.h}`;
  const d = Math.round(h / 24);
  if (d > 7) return dayText(sec * 1000, lang); // older news: its date
  return lang === "en" ? `${d}${L.d}` : `${d} ${L.d}`;
}

export function clock(sec, lang) {
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(sec * 1000));
}

// Small photo through a free resizing service, so phones download a few KB instead of a big photo.
export function thumb(url, w, h, proxy) {
  if (!url) return "";
  if (!proxy) return url;
  return proxy.replace("{url}", encodeURIComponent(url.replace(/^https?:\/\//, ""))).replace("{w}", w).replace("{h}", h);
}

// The order the 15 questions are shown in: What, Who, Whom, Whose, When, Why, Which, Where, How, How many, How much,
// How long, How often, How far, How old. The numbers are the answers' places in the database (scripts/lib/answers.mjs):
// the first 9 are older than the other 6, and a story written before them has only those 9.
export const Q_ORDER = [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11, 12, 13, 14];
const NOT_SAID = { hi: "जानकारी नहीं", en: "Not mentioned" };
const HOW_OLD = 14;
// Hindi has two words for "How old?": a person's age, and how old a thing is
const label = (i, answer, lang) => (lang === "hi" && i === HOW_OLD && answer !== NOT_SAID.hi && !/पुरान/.test(answer) ? "कितनी उम्र" : T[lang].q[i]);

// The AI marks the most important names and numbers with **…**: bold on the page, gone everywhere else
export const bold = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*\*/g, "");
export const unbold = (s) => String(s ?? "").replace(/\*\*/g, "");
export const boldWords = (s) => [...String(s ?? "").matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]);

// The story told in 3 or 4 sentences, one after the other: item.b = [["What happened", "39 village heads …"], …]. The first
// part says what the sentence is about. Readers don't see it: they read one paragraph.
const ended = (s, lang) => (/[.!?।|…:;][\s"'”’)\]*]*$/.test(s) ? s : `${s}${lang === "hi" ? "।" : "."}`);
export const paragraphHTML = (item, lang) => (item.b?.length ? `<p class="sum">${item.b.map(([, s]) => bold(ended(s, lang))).join(" ")}</p>` : "");

// The answers to the questions, one row each: every question the AI was asked is shown, and one that the story does not
// answer says "Not mentioned". (A story from before the last 6 questions were asked shows its 9.)
// item.by = { 14: "NDTV" }: the newspaper whose text is shown leaves this question open, and NDTV answers it
export function qaHTML(item, lang) {
  const by = (i) => (item.by?.[i] ? ` <small>(${esc(item.by[i])})</small>` : "");
  const rows = Q_ORDER.map((i) => [i, item.q?.[i]])
    .filter(([, a]) => a)
    .map(([i, a]) => `<div class="qa__row${a === NOT_SAID[lang] ? " qa__row--no" : ""}"><dt>${label(i, a, lang)}?</dt><dd>${esc(a)}${by(i)}</dd></div>`)
    .join("");
  return rows && `<dl class="qa">${rows}</dl>`;
}

// A story in short: the paragraph, then the answers; or its first words while the AI has not written it yet
export function storyHTML(item, lang) {
  if (item.q) return paragraphHTML(item, lang) + qaHTML(item, lang);
  const snip = item.x ? `<span class="qa__snip">${esc(item.x)}</span>` : "";
  return young(item) ? `<p class="qa__coming">${esc(T[lang].coming)}${snip}</p>` : snip ? `<p class="qa__coming">${snip}</p>` : "";
}

// The editor's correction (config/corrections.json), at the top of the story
export const fixHTML = (fix, lang) => (fix ? `<p class="st__fix l-${lang}" lang="${lang}"><b>${esc(T[lang].correction)}${fix.date ? ` (${esc(fix.date)})` : ""}:</b> ${esc(fix[lang])}</p>` : "");

// One story in a list. `href` = our story page (or the original website when Gemini hasn't written it yet).
export function itemHTML(item, lang, ctx) {
  const L = T[lang];
  const done = !!(item.q || item.k); // k: written by the AI (its text and answers are on its own page, not in the lists)
  const href = done ? `${ctx.base}/story/${item.i}/` : item.u;
  const ext = done ? "" : ` target="_blank" rel="noopener nofollow"`;
  const img = item.img ? `<img class="it__img" src="${esc(thumb(item.img, 144, 144, ctx.proxy))}" data-full="${esc(item.img)}" alt="" loading="lazy" decoding="async" width="72" height="72">` : `<span class="it__img it__img--icon" aria-hidden="true">${ctx.icon(item.g?.[0])}</span>`;
  const big = item.big ? `<span class="badge badge--big">${L.big}</span>` : "";
  // web: news found on the internet (in search results): it looks like ours; a tap shows answers the AI writes then
  const coming = done || item.web || !young(item, ctx.now) ? "" : `<span class="badge">${L.coming}</span>`;
  const place = item.pn ? `<span class="it__place">${esc(item.pn)}</span>` : "";
  const also = item.n ? `<span class="it__also">${esc(L.alsoN(item.n))}</span>` : "";
  // (t0: 0 = nobody knows when this news from the internet came out)
  const time = item.t0 === 0 ? "" : ` · <time datetime="${new Date(item.t * 1000).toISOString()}">${esc(ago(item.t, lang, ctx.now))}</time>`;
  return `<article class="it" data-id="${item.i}"${item.web ? " data-web" : ""}>
<a class="it__link" href="${esc(href)}"${ext} data-id="${item.i}"${item.ho ? ` title="${esc(item.ho)}"` : ""}>${img}<span class="it__body"><span class="it__h">${big}${esc(item.h)}</span>
<span class="it__meta">${esc(item.src)}${time}${place ? ` · ${place}` : ""}${also ? ` · ${also}` : ""} ${coming}</span></span></a>
</article>`;
}
