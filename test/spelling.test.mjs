// Damaged Hindi (scripts/lib/spelling.mjs). The broken texts are real answers of Gemini from December 2026.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { fixSmall } from "../scripts/lib/letters.mjs";
import { brokenStories, fixWords, fold, isBrokenAnswer, knownWords, oddWords, RIGHT_FORMS, sameName, settleNames, sureForm } from "../scripts/lib/spelling.mjs";

// The words of the news websites, here only of a few headlines ("enough" of them is 20,000)
const HEADLINES = [
  "शरद पवार पर टिप्पणी करने पर राहुल गांधी की आलोचना", "भाजपा से निष्कासित चौथाराम ने चुनाव लड़ने की घोषणा की", "मगध विश्वविद्यालय में शिक्षकों को डिजिटल शिक्षण का प्रशिक्षण",
  "कलश योजना में वसूली करने पर केंद्र संचालकों के खिलाफ दर्ज करने का निर्देश दिया गया", "पार्टी की राष्ट्रीय अध्यक्ष कल मिर्जापुर के दौरे पर", "साधु यादव को विवादित बयान पर कानूनी नोटिस और चेतावनी",
  "तालाब की नीलामी शुक्रवार को होगी", "गांव के लोगों ने तालाब बचाने की मांग की", "मछली पालन के लिए तालाब नीलाम हुआ", "एनडीए में सीट बंटवारे पर अंतिम दौर की बैठक", "पुलिस ने घर में घुसने से रोका",
];
const words = { ...knownWords(HEADLINES.map((t) => ({ t }))), enough: true };
const said = (h, q = [], en = "News", p) => ({ hi: { h, q, ...(p ? { p } : {}) }, en: { h: en, q: [] } });
const parts = (list, own = "") => list.map((a) => oddWords(a, own, words));

const BROKEN = [
  said("रहल गांधी पर बरसे रहात कादरी", ["शरद पवार पर टिप्णी करने पर राहुल गांधी की आलोचना की गयी।"], "Rahat Qadri attacks Rahul Gandhi"),
  said("भाजपा से निश्कासित चौथाराम ने किवा करने की गोषणा", ["विधानसभा चुनाव मरवाड़ लड़ने की"], "Chautharam expelled from BJP"),
  said("मगध विश्वविद्यलय में शिक्षण पर कर्कशला", ["मगध विश्वविद्यलय में फ्थी शिक्शकों को प्रशिक्षण"], "Workshop at Magadh University"),
  said("कमल योजना में वशूली", ["कमल योजना में वशूली करने पर केन्द्र संचलकों के खिलाफ दर्ज करने का निर्देश दिया गया।"], "Money taken in Kamal scheme"),
];
const GOOD = [
  said("तालाब की नीलामी शुक्रवार को", ["गांव के लोगों ने तालाब बचाने की मांग की"], "Pond auction on Friday"),
  said("कैनेडी ने तालाब बचाने की मांग की", ["बैंकर कैनेडी"], "Kennedy, a banker, wants to save the pond"),
  said("मछली पालन के लिए तालाब नीलाम", ["पार्टी के लोगों ने"], "Pond auctioned for fish"),
];

test("an answer with broken Hindi is noticed, a good one is not", () => {
  assert.ok(isBrokenAnswer(parts(BROKEN)));
  assert.ok(isBrokenAnswer(parts([...BROKEN, GOOD[0], GOOD[2]])), "also when two of its stories are fine");
  assert.ok(!isBrokenAnswer(parts(GOOD)));
  assert.ok(isBrokenAnswer(parts([said("इननननन नद नद नद", ["तेलंगल हलकन नरन नदन नद।"]), said("बंगल में नेनन नदन", ["बानननशी सरगरैजिजशी"]), GOOD[0]])), "nonsense is not near any word");
  assert.ok(!isBrokenAnswer([]));
  // an answer can also break on its way, or be broken only here and there: { odd, all } of its stories
  const like = (...list) => list.map((n) => ({ odd: Array(n).fill("सॉनल"), all: 40 }));
  assert.ok(isBrokenAnswer(like(0, 0, 0, 0, 0, 0, 0, 0, 4, 5, 4)));
  assert.ok(isBrokenAnswer(like(...Array(12).fill(2.7).map(Math.round))), "7 of 100 words in all stories together");
  assert.ok(!isBrokenAnswer(like(0, 0, 0, 0, 0, 0, 0, 0, 0, 20, 20)), "two stories can be about something rare");
});

test("the limits: 4 odd words of 100 are a good answer, 8 a broken one", () => {
  const answer = (...odd) => Array.from({ length: 12 }, (_, i) => ({ all: 50, odd: Array(odd[i % odd.length]).fill("x") }));
  assert.ok(!isBrokenAnswer(answer(2)), "4 of 100: the most that was measured in a good one");
  assert.ok(isBrokenAnswer(answer(4)), "8 of 100: the least in a broken one");
  assert.ok(!isBrokenAnswer([{ all: 30, odd: ["x", "x", "x", "x"] }, { all: 20, odd: [] }]), "4 words are too few");
  const some = (n) => knownWords([{ t: Array.from({ length: n }, (_, i) => String.fromCodePoint(0x915 + (i % 30), 0x915 + (Math.floor(i / 30) % 30), 0x915 + (Math.floor(i / 900) % 30))).join(" ") }]).enough;
  assert.deepEqual([some(15000), some(25000)], [false, true], "the words of a day are too few, those of a week enough");
});

test("a word is odd only when nobody else uses it", () => {
  const odd = (h, own = "", en = "") => oddWords(said(h, [], en), own, words).odd;
  assert.deepEqual(odd("तालाब की नीलामी"), []);
  assert.deepEqual(odd("कैनेडी बैंकर"), ["कैनेडी", "बैंकर"]);
  assert.deepEqual(odd("कैनेडी बैंकर", "", "Kennedy is a banker"), [], "names and English words sound like the English version");
  assert.deepEqual(odd("डरनलड", "कल डरनलड आए"), [], "a word of the article itself");
  assert.deepEqual(odd("केन्द्र संचालकों"), [], "another spelling: केंद्र");
  assert.deepEqual(odd("गयी सेन्टर कॉलेज", "गई सेंटर कालेज"), []);
  assert.deepEqual(oddWords(said("तालाब", [], "News", [["तालाब", "**डरनलड** की नीलामी"]]), "", words).odd, ["डरनलड"], "the points are looked at, too");
  const wrote = { ...knownWords([1, 2, 3].map(() => ({ t: "", a: said("परजीवी") }))), enough: true };
  assert.deepEqual(oddWords(said("परजीवी"), "", wrote).odd, [], "three other stories of the AI use it");
});

test("the stories of a broken answer are found among saved ones", () => {
  const at = 1766000000000;
  const saved = (list, from) => list.map((a, i) => ({ id: `${from}-${i}`, t: "", a: { ...a, at: from + i * 40 } })); // (put into the database one after the other)
  const good = saved(GOOD, at);
  const broken = saved(BROKEN, at + 1500); // (the next answer)
  assert.deepEqual(brokenStories([...broken, { t: "not written" }, ...good], words).map((s) => s.id).sort(), broken.map((s) => s.id).sort());
  assert.deepEqual(brokenStories([...broken, ...good], { ...words, enough: false }), [], "with too few known words nothing is judged");
  assert.deepEqual(brokenStories(broken.slice(0, 2), words), [], "one or two stories can be about something rare");
  assert.deepEqual(brokenStories(broken.map((s) => ({ ...s, x: [s.a.hi.h, ...s.a.hi.q].join(" ") })), words), [], "the articles themselves have these words");
  assert.equal(knownWords(HEADLINES.map((t) => ({ t }))).enough, false);
});

test("a damaged word becomes the article's own word", () => {
  const fixed = (text, own) => {
    const a = said(text);
    const changes = fixWords(a, own, words);
    assert.equal(changes.length > 0, a.hi.h !== text);
    return a.hi.h;
  };
  for (const [wrong, right, own] of [
    ["राजास्थान में बारिश", "राजस्थान में बारिश", "राजस्थान में बारिश हुई। राजस्थान के किसान खुश हैं।"],
    ["तीन लोगों की गिरफ्तरी", "तीन लोगों की गिरफ्तारी", "पुलिस ने गिरफ्तारी की। तीन गिरफ्तारी और होंगी।"],
    ["पशुपलाकों को मदद", "पशुपालकों को मदद", "पशुपालकों को मदद मिलेगी, पशुपालकों ने कहा"],
    ["समाजवादी पार्ठी की बैठक", "समाजवादी पार्टी की बैठक", "समाजवादी पार्टी की बैठक, समाजवादी पार्टी के नेता"],
    ["नाबालिक की जमीन", "नाबालिग की जमीन", "नाबालिग की जमीन बेची, नाबालिग ने कहा"],
    ["**अंतिग दौर** की बात", "**अंतिम दौर** की बात", "बातचीत अंतिम दौर में है, अंतिम दौर"],
    ["নवाचार को बढ़ावा", "नवाचार को बढ़ावा", "नवाचार को बढ़ावा, नवाचार केंद्र"],
    ["यार्ता में भीड़", "यात्रा में भीड़", "यात्रा निकली, यात्रा शुरू"],
    ["भव्य सतकार हुआ", "भव्य सत्कार हुआ", "भव्य सरकार, सरकार का भव्य सत्कार, सत्कार"], // (not "सरकार")
  ]) assert.equal(fixed(wrong, own), right);
  for (const [text, own] of [
    ["असंसदीय शब्द", "संसदीय समिति, संसदीय दल"], // the contrary
    ["वैशाली महाले", "महिला आयोग, महिला नेता"], // a surname
    ["मुस्लिमीन के नेता", "मुस्लिम नेता, मुस्लिम समाज"],
    ["पेंशनधारकों की मांग", "पेंशन की मांग, पेंशन योजना"],
    ["नजरबंदी खत्म", "नजरबंद नेता, नजरबंद रहे"],
    ["डीडीपीआर ने कहा", "डीपीआर तैयार, डीपीआर मंजूर"],
    ["मंडलवार प्रभारी", "मंगलवार को बैठक, मंगलवार शाम"],
    ["बिनकरों को मदद", "बुनकरों को मदद मिली"], // (the article has its word only once, and nobody else uses it: it can be the wrong one)
    ["घर में घुसने से रोका", "घर में गुसने से रोका, गुसने"], // (the article has the slip, the AI is right)
    ["केंद्र संचालकों की मांग", "केंद्र संचलकों की मांग, संचलकों ने कहा"], // (the same with a long word)
    ["काम रुकेगा नहीं", "काम रोकेगा कौन, वह रोकेगा"], // two verbs
    ["सेवाएं रुकीं", "सेवाएं रोकीं, सेवाएं रोकीं"],
    ["पर्यवेक्षिकाओं की बैठक", "पर्यवेक्षकों की बैठक, पर्यवेक्षकों"], // (women)
    ["पैंतालीस मिनट", "पैंतीस मिनट, पैंतीस मिनट"],
    ["पारंपरिक परिधान", "प्रधान ने कहा, प्रधान"],
    ["22वीं किस्त", "23वीं किस्त आएगी, 23वीं किस्त"], // (a wrong number is not a slip of the pen)
    ["सोमवीर ने कहा", "सोमवार को बैठक, सोमवार"], // a name
    ["गिरा रमेशवर", "गिरा रमेशवर, गिरा रमेश्वर, रमेश्वर"], // (the article writes both)
    ["शहर बैंगलोर में", "शहर बेंगलुरु में, शहर बेंगलुरु"], // the old name
  ]) assert.equal(fixed(text, own), text);
  assert.deepEqual(fixWords(said("राजास्थान"), "राजस्थान राजस्थान", { ...words, enough: false }), []);
  // a neighbour that stands in 500 headlines ("रुपये") says nothing
  const [near, own] = [said("मंडलवार रुपये"), "मंगलवार रुपये, मंगलवार"];
  assert.deepEqual(fixWords(said("मंडलवार रुपये"), own, words), [["मंडलवार", "मंगलवार"]]);
  assert.deepEqual(fixWords(near, own, { ...words, seen: new Map([...words.seen, ["रुपए", 500]]) }), []);
  assert.deepEqual(fixWords(undefined, "", words), []);
  const a = { hi: { h: "गिरफ्तारी", p: [["गिरफ्तरी", "**गिरफ्तरी** की मांग"]], q: ["गिरफ्तरी", "उल्लेख नहीं"] }, en: {} };
  assert.deepEqual(fixWords(a, "गिरफ्तारी गिरफ्तारी", words), [["गिरफ्तरी", "गिरफ्तारी"]]);
  assert.deepEqual(a.hi, { h: "गिरफ्तारी", p: [["गिरफ्तारी", "**गिरफ्तारी** की मांग"]], q: ["गिरफ्तारी", "उल्लेख नहीं"] });
  const where = { hi: { h: "" }, en: {}, place: { spot: "Town Hall", spot_hi: "ताउनहाल", local_hi: "" } };
  assert.deepEqual(fixWords(where, "टाउनहाल मैदान, टाउनहाल", words), [["ताउनहाल", "टाउनहाल"]]);
  assert.deepEqual(where.place, { spot: "Town Hall", spot_hi: "टाउनहाल", local_hi: "" });
});

test("letters with only one right form, and stray signs, need no article", () => {
  for (const [wrong, right] of [["चााईबासा", "चाईबासा"], ["ताेगड़िया", "तोगड़िया"], ["अाैचक", "औचक"], ["ब्लैकराॅक", "ब्लैकरॉक"], ["कृष्णाैया", "कृष्णैया"], ["अज्हर", "अज्हर"], ["पिंंग्री", "पिंग्री"], ["उन्हें तुम्हारा", "उन्हें तुम्हारा"]]) assert.equal(sureForm(wrong), right);
  for (const [wrong, right] of [["आॅर्डर", "ऑर्डर"], ["एेंशियल", "ऐंशियल"], ["साइिएंट", "साइएंट"], ["िससे गांव को", "इससे गांव को"], ["गाडि़यों", "गाड़ियों"], ["पीडि़त", "पीड़ित"], ["आ़जमगढ़", "आजमगढ़"], ["ई़डी", "ईडी"], ["आ़ज़ादी", "आज़ादी"], ["मंत्री **आधार अर्जुन** को", "मंत्री **आधव अर्जुन** को"]]) assert.equal(sureForm(wrong), right.normalize("NFC"));
  for (const s of ["जीत का आधार अर्जुन रहे", "बड़ी गाड़ियों की ज़मीन"]) assert.equal(sureForm(s), s);
  const a = { hi: { h: ",कांग्रेस पर हमला", q: [">& उन्होंने कहा", ">5 किमी", "&TV चैनल", "काल \u200b\u200bसे"], p: [["यूूपीआई", "**यूूपीआई** से"]] }, en: { h: "News", q: ["A <i>suo motu</i> statement", "> 5 km", "> Rs 500 crore", "S&P 500", "x < 5", "<U-19> team"] } };
  fixSmall(a);
  assert.deepEqual(a.hi, { h: "कांग्रेस पर हमला", q: ["उन्होंने कहा", ">5 किमी", "&TV चैनल", "काल से"], p: [["यूपीआई", "**यूपीआई** से"]] });
  assert.deepEqual(a.en.q, ["A suo motu statement", "> 5 km", "> ₹500 crore", "S&P 500", "x < 5", "<U-19> team"]);
});

test("words that are surely misspelt", () => {
  const want = {
    "वे आज पहुचेंगी, सब पहुचे": "वे आज पहुंचेंगी, सब पहुंचे", "बुज़र्गों को मंहगाई से राहत": "बुज़ुर्गों को महंगाई से राहत", "सउदी अरब और तइवान": "सऊदी अरब और ताइवान", "पंतजलि और बजज के शेयर": "पतंजलि और बजाज के शेयर",
    "पीएम नरेद्र मोदी, जगगा रेड्डी": "पीएम नरेंद्र मोदी, जग्गा रेड्डी", "**कुकराच** जनता पार्टी, कॉकローチ जनता पार्टी": "**कॉकरोच** जनता पार्टी, कॉकरोच जनता पार्टी", "आईर्डाई का नियम": "इरडाई का नियम",
    "बढ़ाई बिना टैक्स चीनी की आयत": "बढ़ाया बिना टैक्स चीनी का आयात", "IIT रोपण में पौधों का रोपण": "IIT रोपड़ में पौधों का रोपण", "आईआईटी रोपण": "आईआईटी रोपड़", "ताльбеहट में पानी, सांसद एन.के. प्रेमचandran": "तालबेहट में पानी, सांसद एन.के. प्रेमचंद्रन",
  };
  for (const [wrong, right] of Object.entries(want)) assert.equal(sureForm(wrong), right.normalize("NFC"));
  // right words, and a village that begins like a wrong one
  for (const s of ["फलदार पेड़ों का रोपण", "आईआईटी रोपड़", "मंहगापुर गांव", "कुरान की आयत", "वे पहुंचेंगी", "अजय बजाज", "मिस्त्री और कारीगर", "मार्केंटाइल लॉ"]) assert.equal(sureForm(s), s.normalize("NFC"));
  // … and the site's own names of places, companies, newspapers and groups
  for (const file of ["places", "stocks", "sources", "groups", "countries", "words"]) {
    const own = fs.readFileSync(new URL(`../config/${file}.json`, import.meta.url), "utf8");
    assert.ok(sureForm(own) === own, file);
  }
  // every pair of the table does its work, and a right form is never changed (the robot runs every 30 minutes)
  for (const [wrong, right] of RIGHT_FORMS) assert.deepEqual([sureForm(wrong), sureForm(right)], [right, right]);
});

test("the Hindi name of a place: the one most stories write", () => {
  const place = (l, t, names, n = 1) => Array.from({ length: n }, () => ({ s: "ok", loc: { s: "up", d: l, ...t }, a: { place: { ...names } } }));
  const db = {
    names: { "up/gorakhpur": "गोरखपुर", "up/gorakhpur/gorakhpur": "गीरखनुन", "up/budaun/bisauli": "बिनावर", "up/mau/ghosi": "घोसी", "up/kaushambi/karari": "करारी" },
    stories: [
      ...place("gorakhpur", { l: "gorakhpur" }, { local_hi: "गोरखपुर", district_hi: "गोरखपुर" }, 3),
      ...place("budaun", { l: "bisauli" }, { local_hi: "बिसौली" }, 2),
      ...place("mau", { l: "ghosi" }, { local_hi: "घोसि" }),
      ...place("maharajganj", {}, { district_hi: "महाराजगंज" }),
      ...place("kaushambi", { l: "karari" }, { local_hi: "कसारी" }, 2),
      ...place("jhansi", { l: "moth" }, { local_hi: "मोठ" }),
      { s: "ok", loc: { c: "world" }, a: { place: { country: "Nepal" } } },
      { s: "new", loc: { s: "up", d: "mau" } },
    ],
  };
  const seen = { ...knownWords([{ t: "गोरखपुर बिसौली करारी" }]), enough: true };
  assert.deepEqual(settleNames(db, seen), { names: 3, stories: 1 });
  assert.deepEqual(db.names, { "up/gorakhpur": "गोरखपुर", "up/gorakhpur/gorakhpur": "गोरखपुर", "up/budaun/bisauli": "बिसौली", "up/mau/ghosi": "घोसी", "up/kaushambi/karari": "करारी", "up/jhansi/moth": "मोठ" }, "(the news websites write करारी)");
  assert.equal(db.stories[6].a.place.district_hi, "महराजगंज", "a district's name comes from the list");
  assert.deepEqual(settleNames(db, seen), { names: 0, stories: 0 });
  // (slips of the AI that were learned once)
  const learned = { stories: [], names: { "up/rampur/khajuriya": ", खजुरिया", "hr/nuh/puhana": "पु पुन्हाना", "up/mathura/saunkh": "साैंख", "up/mau/ghosi": "घोसी" } };
  assert.deepEqual(settleNames(learned, seen), { names: 3, stories: 0 });
  assert.deepEqual(learned.names, { "up/rampur/khajuriya": "खजुरिया", "hr/nuh/puhana": "पुन्हाना", "up/mathura/saunkh": "सौंख", "up/mau/ghosi": "घोसी" });
  assert.ok(sameName("पश्चिम बर्द्धमान", "पश्चिम बर्धमान") && sameName("सरायकेला खरसावां", "सरायकेला-खरसावां"));
  assert.ok(!sameName("नई दिल्ली", "दिल्ली") && !sameName("दिल्ली", "दिल्ली कैंट") && !sameName("हिसार", "हांसी"));
  assert.equal(fold("ज़मीन गाँव"), "जमीन गांव");
});

test("the Hindi name of a place: what must not change, and garbled names", () => {
  const place = (where, en, names, n = 1, s = "ok") => {
    const [st, d, l] = where.split("/");
    return Array.from({ length: n }, () => ({ s, loc: { s: st, d, l }, a: { place: { ...en, ...names } } }));
  };
  const db = {
    names: { "up/mau/ghosi": "घोसी", "up/budaun/bisauli": "बिसौली", "up/kanpur-nagar/kanpur-nagar": "कानपुर", "up/maharajganj/maharajganj": "महाराजगंज", "up/jhansi/moth": "मोठ", "up/moradabad/bilari": "बिलारी", "up/bijnor/nahtaur": "नूरपुर", "up/jhansi/mauranipur": "मऊरानीपुर", "kl/ernakulam/kanayannur": "कनायन्नूर", "tg/rangareddy/shadnagar": "शदनगर", "hr/karnal/indri": "इंद्री" },
    stories: [
      ...place("up/mau/ghosi", {}, { local_hi: "घोसि" }, 3), ...place("up/mau/ghosi", {}, { local_hi: "घोसी" }, 2), // (3 : 2 is not nearly everybody)
      ...place("up/budaun/bisauli", {}, { local_hi: "बिसौली" }, 3), ...place("up/budaun/bisauli", {}, { local_hi: "उझानी" }),
      ...place("up/jhansi/moth", {}, { local_hi: "मौठ" }, 3, "skip"), // (left out: nobody sees them)
      { s: "ok", loc: { s: "up", d: "moradabad", t: "bilari", l: "bilari" }, a: { place: { local: "Bilari", tehsil: "Bilari", tehsil_hi: "बिल्सी", local_hi: "बिल्सी", district: "Moradabad", district_hi: "रामपुर" } } },
      ...place("up/bijnor/nahtaur", { local: "Nahtaur", district: "Bijnor" }, { local_hi: "नहटौर", district_hi: "डीडीयू" }),
      ...place("up/jhansi/mauranipur", { local: "Mauranipur" }, { local_hi: "मोठ" }), // (another place of the same district)
      ...place("mn/imphal-west/imphal", {}, { local_hi: "इम्फाल", district_hi: "इम्फाल पश्चिम" }),
      ...place("hr/ambala/ambala-cantt", { local: "Ambala Cantt" }, { local_hi: "अंबाला छावनी" }), // (another word for it, not another place)
      ...place("hr/ambala/ambala-cantt", { local: "Ambala Cantt" }, { local_hi: "अंबाला कैंट" }, 3),
      ...place("kl/ernakulam/kanayannur", { local: "Kanayannur" }, { local_hi: "कन्नामयंल" }),
      ...place("up/sant-kabir-nagar/khalilabad", {}, { local_hi: "खलीलाबाद", district_hi: "संतकबीरनगर" }),
      { s: "ok", loc: { s: "tg", d: "rangareddy", t: "shadnagar", l: "shadnagar" }, a: { place: { tehsil_hi: "शादनगर", local_hi: "शादनगर" } } }, // (tehsil and place: two votes)
      ...place("hr/karnal/indri", {}, { local_hi: "इंदरी" }, 2), // (the news websites write "इंद्री")
    ],
  };
  const [town, district] = [(i) => db.stories[i].a.place.local_hi, (i) => db.stories[i].a.place.district_hi];
  const seen = { ...knownWords([{ t: "बिल्सी रामपुर इंद्री" }]), enough: true };
  settleNames(db, seen);
  assert.deepEqual(db.names, {
    "up/mau/ghosi": "घोसी", "up/budaun/bisauli": "बिसौली", "up/kanpur-nagar/kanpur-nagar": "कानपुर", "up/maharajganj/maharajganj": "महराजगंज", "up/jhansi/moth": "मोठ", "up/moradabad/bilari": "बिलारी",
    "up/bijnor/nahtaur": "नहटौर", "up/jhansi/mauranipur": "मऊरानीपुर", "kl/ernakulam/kanayannur": "कनायन्नूर", "mn/imphal-west/imphal": "इंफाल", "hr/ambala/ambala-cantt": "अंबाला कैंट",
    "up/sant-kabir-nagar/khalilabad": "खलीलाबाद", "tg/rangareddy/shadnagar": "शादनगर", "hr/karnal/indri": "इंद्री",
  }, "(only Maharajganj, the seat of its district, gets the official name)");
  assert.equal(town(8), "उझानी", "a story about another town, without an English name");
  assert.deepEqual([town(12), district(12)], ["बिल्सी", "रामपुर"], "real names: perhaps the English name is the wrong one");
  assert.deepEqual([town(13), district(13)], ["नहटौर", "बिजनौर"]);
  assert.deepEqual([town(15), district(15)], ["इंफाल", "इंफाल पश्चिम"], "the town is written like its district");
  assert.deepEqual([town(14), town(16), town(20), district(21)], ["मोठ", "अंबाला छावनी", "कनायन्नूर", "संत कबीर नगर"]);
  assert.deepEqual(settleNames(db, seen), { names: 0, stories: 0 });
});
