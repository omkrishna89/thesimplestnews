// Damaged Hindi. Gemini's Hindi sometimes comes back broken: about 1 answer of 150 in all of its stories ("अमेरीकी
// रश्रश्ट्रपति", "इननननन नद नद"), and 1 or 2 of 100 other stories in a single word ("शुकृवर", "राजास्थान"). No AI is asked
// here and nothing is guessed: a word is odd when nobody else uses it, in the 50,000 headlines and descriptions of the
// news websites in the database, in the article itself and in other stories.
//  - An answer with many odd words is thrown away, and Gemini is asked again (isBrokenAnswer).
//  - A single odd word that is nearly the same as a word of the article is replaced by the article's word (fixWords).
import { sound } from "../../src/assets/js/place.js";
import { isNotSaid } from "./answers.mjs";
import { districtName, learnedName } from "./places.mjs";

// One word, without the differences that are no mistake: "ज़मीन" = "जमीन", "गाँव" = "गांव"
export const fold = (w) => w.normalize("NFD").replace(/[\u093c\u200c\u200d]/g, "").replace(/\u0901/g, "\u0902").normalize("NFC");
// … and "सेन्टर" = "सेंटर", "गयी" = "गई", "किये" = "किए", "कॉलेज" = "कालेज": other spellings of the same word
const variant = (f) => f.replace(/[ङञणनम]्(?=[क-ह])/g, "ं").replace(/यी/g, "ई").replace(/ये/g, "ए").replace(/[ॅॉ]/g, "ा").replace(/ऑ/g, "आ");
// Wrong letters with only one right form, in every word: the same sign twice ("चााईबासा"), one sign typed as two
// ("ताेगड़िया" = "तोगड़िया", "कृष्णाैया" = "कृष्णैया", "आॅर्डर" = "ऑर्डर"), and the dot of "ड़" and "ज़" in the wrong place ("गाडि़यों",
// "आ़जम")
const SURE = [
  [/([\u0901-\u0903\u093c\u093e-\u094d])\1+/g, "$1"],
  [/अा/g, "आ"],
  [/आे/g, "ओ"],
  [/आै/g, "औ"],
  [/ाे/g, "ो"],
  [/ाै(?=या)/g, "ै"],
  [/ाै/g, "ौ"],
  [/ा[ॅॉ]/g, "ॉ"],
  [/आ[ॅॉ]/g, "ऑ"],
  [/एे/g, "ऐ"],
  [/इि/g, "इ"],
  [/^ि(?=स)/g, "इ"], // ("िससे गांव के लोगों को …")
  [/([कखगजडढफ])([\u093e-\u094c])\u093c/g, "$1\u093c$2"],
  [/([\u0904-\u0914\u093e-\u094d])\u093c/g, "$1"],
  [/(?<=(?:^|: |मंत्री )\**)आधार अर्जुन/g, "आधव अर्जुन"], // (Tamil Nadu's minister Aadhav Arjuna)
];
// Words that the AI misspelled in real stories and that can't be anything else: in 97,000 headlines and descriptions of the
// newspapers they stand 0 to 4 times ("जागरुक" 11 times, "जागरूक" 531 times). A word that is right somewhere else has its
// neighbour with it: "रोपण" is planting, "IIT रोपण" is Ropar.
const WHOLE = `
सउदी=सऊदी · दवाब=दबाव · रूपये=रुपये · रूपए=रुपए · व्याज=ब्याज · डिसंबर=दिसंबर · सराकरी=सरकारी · पाच=पांच · करोड़ो=करोड़ों · शिकायतो=शिकायतों · दुकाने=दुकानें · तयारी=तैयारी
धिकारियों=अधिकारियों · ससद=संसद · लखनउ=लखनऊ · झंसी=झांसी · बारबंकी=बाराबंकी · चित्कूट=चित्रकूट · चित्तकूट=चित्रकूट · तिरुप्ति=तिरुपति · इस्लामबाद=इस्लामाबाद · फिजीपींस=फिलीपींस
मिस्त्र=मिस्र · मंगलाुरू=मंगलुरु · ारत=भारत · अमरुवती=अमरावती · सोशस=सोशल · गरावट=गिरावट · बजज=बजाज · अकोर्ट=कोर्ट · धर्ती=धरती · डनाल्ड=डोनाल्ड · मंहगा=महंगा · मंहगी=महंगी · मंहगे=महंगे
मंहगाई=महंगाई · समाजिक=सामाजिक · अपराधिक=आपराधिक · व्यासायिक=व्यावसायिक · व्यवसायिक=व्यावसायिक · संगठनिक=सांगठनिक · छोड़कार=छोड़कर · फांघकर=फांदकर · एफआईर=एफआईआर · हकिंग=हैकिंग
निलंबत=निलंबित · ठगेने=ठगने · कटौति=कटौती · स्वय=स्वयं · यातयात=यातायात · ओपेनएआई=ओपनएआई · एथ्रोपिक=एंथ्रोपिक · इंथ्योरेंस=इंश्योरेंस · फक्टर=फैक्टर · नोकझोक=नोकझोंक · ददर्जनों=दर्जनों
सफलतापर्वक=सफलतापूर्वक · स्वानिधि=स्वनिधि · संजीवीनी=संजीवनी · मनोनित=मनोनीत · समरस्ता=समरसता · युथ=यूथ · असदद्दीन=असदुद्दीन · जगगा=जग्गा · हिंमंता=हिमंता · सिद्दारमैया=सिद्धारमैया
अच्चनाइूदु=अच्चन्नायडू · पूिला=पूला · बंजरग=बजरंग · कमीयुनिटी=कम्युनिटी · अंस्थाई=अस्थाई · हतियातन=एहतियातन · बाखड़ा=भाखड़ा · अपदस्त=अपदस्थ · इटरन्ल=इटरनल · स्पेववॉक=स्पेसवॉक
फार्मिग=फार्मिंग · मछुरों=मछुआरों · पार्टर्स=पार्टनर्स · ऑस्ट्रेनियाई=ऑस्ट्रेलियाई · ऑस्ट्रेियाई=ऑस्ट्रेलियाई · कुकराच=कॉकरोच · ककरोच=कॉकरोच · आईर्डाई=इरडाई · डेरिवेटिड=डेरिवेटिव
सब्सिडयरी=सब्सिडियरी · मिनिमोेल=मिनिमोल · सेंगाोट्टैयान=सेंगोट्टैयान · नबीुलिना=नबीउलिना · युिलीवर=यूनिलीवर · बचाो=बचाओ · काोष=का दोष · नौोदक=नोदक · ड्यूो=ड्यूओ · केोनेक्स=केओनेक्स
बिलीॉन्गिंग=बिलॉन्गिंग · स्कुल=स्कूल · स्कुलों=स्कूलों · मार्केंट=मार्केट · इको्रैप=इकोरैप · जिका्रोन=जिकारोन · आिको=आइको · प्रोसि्यूमर्स=प्रोस्यूमर्स · मू्यांकन=मूल्यांकन · पूर्ोत्तर=पूर्वोत्तर
ताльбеहट=तालबेहट · कॉकローチ=कॉकरोच · प्रेमचandran=प्रेमचंद्रन · साइčić=साइचिच
ोत्तर मानसून=पूर्वोत्तर मानसून · नेंद्र मोदी=नरेंद्र मोदी · असोक गहलोत=अशोक गहलोत · एिस बैंक=एक्सिस बैंक · नॉन-बैकिंग=नॉन-बैंकिंग · मौस की सजा=मौत की सजा
अमित स्याही=अमिट स्याही · बढ़ाई बिना टैक्स चीनी की आयत=बढ़ाया बिना टैक्स चीनी का आयात · उज्जवला योजना=उज्ज्वला योजना · लाखपति दीदी=लखपति दीदी · गोवा फॉर्मेंट पार्टी=गोवा फॉरवर्ड पार्टी
IIT रोपण=IIT रोपड़ · आईआईटी रोपण=आईआईटी रोपड़ · अव्वल, रोपण चौथे=अव्वल, रोपड़ चौथे`;
// … and the beginnings of such words: "पहुचे", "पहुचेंगी"
const BEGIN = `
पहुच=पहुंच · नरेद्र=नरेंद्र · पंतजलि=पतंजलि · पंतंजलि=पतंजलि · तइवान=ताइवान · अमेरीक=अमेरिक · कॉंग्रेस=कांग्रेस · कॅंग्रेस=कांग्रेस · नाइजेरिया=नाइजीरिया · बुज़र्ग=बुज़ुर्ग · बुजर्ग=बुजुर्ग
अजालत=अदालत · अदलत=अदालत · पार्शद=पार्षद · राजनायिक=राजनयिक · राजयिक=राजनयिक · ऑललाइन=ऑनलाइन · विडियो=वीडियो · वेससाइट=वेबसाइट · वेकसाइट=वेबसाइट
केमीकल=केमिकल · प्लसमेंट=प्लेसमेंट · ड्रॉफ्ट=ड्राफ्ट · एक्पर्ट=एक्सपर्ट · जप्त=जब्त · मुक्दम=मुकदम · मुकुदम=मुकदम · गडबड़=गड़बड़ · उडान=उड़ान · जागरुक=जागरूक · दंपत्ति=दंपति · आंकलन=आकलन
प्रत्यार्पण=प्रत्यर्पण · गवर्रनर=गवर्नर · स्वंय=स्वयं · स्वछ=स्वच्छ · पेजयल=पेयजल · पर्लावरण=पर्यावरण · अधिसचूना=अधिसूचना · उपलव्धि=उपलब्धि · तसीलदार=तहसीलदार · जरूरततमंद=जरूरतमंद
सहारणपुर=सहारनपुर · मल्लिकाअर्जुन=मल्लिकार्जुन · ब्रहमभट्ट=ब्रह्मभट्ट · महाठबंधन=महागठबंधन · मधुबक्खि=मधुमक्खि · गारंतिय=गारंटिय · जन्मतीथि=जन्मतिथि · ढंसने=धंसने · सतीेशन=सतीशन · बीिमा=बीमा`;
const pairs = (list) => list.normalize("NFC").trim().split(/\n| · /).map((pair) => pair.split("="));
export const RIGHT_FORMS = new Map([...pairs(WHOLE), ...pairs(BEGIN)]);
const oneOfThem = (list) => pairs(list).map(([wrong]) => wrong).join("|");
const MISSPELT = new RegExp(`(?<![\\u0900-\\u097f])(?:(?:${oneOfThem(WHOLE)})(?![\\u0900-\\u097f])|${oneOfThem(BEGIN)})`, "g");
export const sureForm = (s) => SURE.reduce((x, [wrong, right]) => x.replace(wrong, right), String(s ?? "")).replace(MISSPELT, (w) => RIGHT_FORMS.get(w));
const WORD = /[\u0900-\u0963\u200c\u200d]+/g;
const hindiWords = (s) => String(s || "").normalize("NFC").match(WORD) || [];
const textsOf = (side) => [side?.h, ...(side?.q || []), ...(side?.p || []).flat()].filter((x) => !isNotSaid(x));

// ---------- which words are known ----------
const ENOUGH = 20000; // a week of news has 35,000 different words; with fewer than this many, good words look odd, too
export function knownWords(stories) {
  const seen = new Map(); // word -> how many headlines and descriptions use it
  const wrote = new Map(); // … and how many of the AI's own stories
  const count = (map, texts) => {
    for (const w of new Set(texts.flatMap(hindiWords).map((x) => variant(fold(x))))) map.set(w, (map.get(w) || 0) + 1);
  };
  for (const s of stories) {
    count(seen, [s.t, s.x]);
    if (s.a?.hi && !s.bad) count(wrote, textsOf(s.a.hi));
  }
  return { seen, wrote, enough: seen.size >= ENOUGH };
}
const isKnown = (v, words) => v.length < 3 || words.seen.has(v) || words.wrote.get(v) > 2;

// ---------- is a whole answer broken? ----------
// The odd words of a story's Hindi texts: { all: how many different words it has, odd: [these words] }
// a: its texts { hi, en }; own: the article, in the source's own words
export function oddWords(a, own, words) {
  const all = [...new Set(textsOf(a?.hi).flatMap(hindiWords).map(fold))];
  const mine = new Set(hindiWords(own).map((w) => variant(fold(w))));
  let heard; // a name or an English word in Hindi letters ("कैनेडी", "बैंकर") sounds like a word of the English version
  const odd = all.filter((f) => {
    const v = variant(f);
    if (mine.has(v) || isKnown(v, words)) return false;
    heard ||= new Set([...textsOf(a.en), own].join(" ").split(/[^A-Za-z]+/).filter((w) => w.length > 2).map(sound));
    return !heard.has(sound(f));
  });
  return { all: all.length, odd };
}
// Measured on 1,900 answers: 8 to 29 of 100 words are odd in a broken one and at most 4 in a good one. An answer with only
// one or two stories can have more: a story about a rare bee or a comet is full of words that no other news needs.
// Some answers break only on their way: then three such stories are enough.
export function isBrokenAnswer(parts) {
  if (parts.filter((x) => x.odd.length > 2 && x.odd.length >= 0.08 * x.all).length > 2) return true;
  const sum = (f) => parts.reduce((n, x) => n + f(x), 0);
  const odd = sum((x) => x.odd.length);
  return odd >= 5 && odd >= 0.065 * sum((x) => x.all) && 3 * sum((x) => (x.odd.length ? 1 : 0)) >= parts.length;
}
// Stories that were saved before this was checked are looked through once, soon after they were written (update.mjs,
// old-store.mjs). Never again later: the names and topics of another week make good answers look broken, too (6 days later
// up to 9 odd words of 100). A higher number: once more.
// Those of a broken answer get the mark "bad": the website shows only their English text (build.mjs).
export const HINDI_CHECK = 1;
// The stories of broken answers among saved ones. The stories of one answer were saved within a few milliseconds.
export function brokenStories(stories, words) {
  if (!words.enough) return [];
  const answers = [];
  for (const s of stories.filter((x) => x.a?.hi && x.a.at).sort((x, y) => x.a.at - y.a.at)) {
    const last = answers.at(-1);
    if (last && s.a.at - last.at(-1).a.at < 300) last.push(s);
    else answers.push([s]);
  }
  return answers.filter((list) => list.length > 2 && isBrokenAnswer(list.map((s) => oddWords(s.a, `${s.t || ""} ${s.x || ""}`, words)))).flat();
}

// ---------- a slip of the pen, or another word? ----------
function letters(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}
// The consonants of a word, a double one once: they are the same in "पशुपलाकों" and "पशुपालकों", "छतीसगढ" and "छत्तीसगढ"
const bones = (f) => f.replace(/ृ/g, "्र").replace(/[\u0901-\u0903\u093e-\u094d]/g, "").replace(/[अ-औ]/g, "").replace(/(.)\1+/g, "$1");
// … two of them have changed places: "यार्ता", "यात्रा"
function swapped(a, b) {
  const i = [...a].findIndex((c, k) => c !== b[k]);
  return a.length === b.length && i >= 0 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}
// The same word with another ending is no slip: "सौंपना" and "सौंपा", "पेंशनधारक" and "पेंशन", "नजरबंदी" and "नजरबंद"
const ENDINGS = new Set(
  [""].concat(
    ("ा ी े ो ु ू ि ं ां ीं ें ैं ों ो ओ ओं ाओ ाओं ुओं ियों ियां ाएं ुएं एं यां यों ना नी ने नों ता ती ते तीं या ये ई ए ईं कर के ाकर ेगा ेगी ेंगे ेंगी एगा एगी एंगे एंगी ाएगा ाएगी ाएंगे ाएंगी " +
      "ाया ाई ाए ाईं ाना ानी ाने ाता ाती ाते वा वाना वाने वानी वाया वाई वाए वाता वाते वाती वाकर ूं ूंगा िए इए ाइए पन वाला वाली वाले दार कार कारी कारों ीय िक इक ित त न क कों ऊ ाऊ ात ाव ावट ाहट वाद वादी जी जन मंद वार वारी " +
      "धारक धारकों रत शील हीन ्स स ंस िंग ेशन ेशंस ौती िका िकाओं िकाएं िकाओ िनी िनियों िनियां").split(" "),
  ),
);
// A word with something in front is another word, too: "असंसदीय" is the contrary of "संसदीय"
const FRONT = /^(?:अ|अन|ना|बे|नि|निर|निस|स|सु|कु|प्र|वि|उप|सह|महा|गैर|अति|परि|प्रति|दुर|पुन|पुनर|अंतर|सर|पर|यू|नव|कम|हम|बद|खुश|व|या|का|के|की|को)$/;
// The English letters by their names: "डीडीपीआर" (DDPR) is not "डीपीआर" (DPR)
const SHORT_FORM = /^(?:डब्ल्यू|क्यू|एक्स|जेड|आई|एफ|एच|एल|एम|एन|एस|आर|वाई|यू|बी|सी|डी|जी|जे|के|ओ|पी|टी|वी|ए|ई)+$/;

// Is w only a slip of the word o? 0 = no, else how many letters are different (both words folded)
function slip(w, o) {
  if (w === o || Math.min(w.length, o.length) < 4 || Math.abs(w.length - o.length) > 3 || SHORT_FORM.test(w)) return 0;
  if (w.startsWith(o) || o.startsWith(w)) return 0; // "मुस्लिमीन" is more than "मुस्लिम"
  let same = 0;
  while (same < w.length && w[same] === o[same]) same++;
  for (let k = same; k >= Math.max(2, same - 2); k--) if (ENDINGS.has(w.slice(k)) && ENDINGS.has(o.slice(k))) return 0;
  if ((w.endsWith(o) && FRONT.test(w.slice(0, -o.length))) || (o.endsWith(w) && FRONT.test(o.slice(0, -w.length)))) return 0;
  const d = letters(w, o);
  if (d > 3) return 0;
  const [a, b] = [bones(w), bones(o)];
  if (d === 1) return Math.min(w.length, o.length) > 4 || (w[0] === o[0] && a === b) ? 1 : 0;
  if (Math.min(w.length, o.length) < 5 || a.length < 3 || w.at(-1) !== o.at(-1)) return 0; // (the surname "महाले" is not "महिला")
  if (a === b) return d; // only the vowel signs are different
  if (d > 2) return 0;
  if (a.length === b.length) return swapped(a, b) ? d : 0;
  // one consonant too many or too few: "छलपमारी", "छापेमारी"
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.length === short.length + 1 && short.length > 2 && a.length > 3 && [...long].some((_, i) => long.slice(0, i) + long.slice(i + 1) === short) ? d : 0;
}

// Letters that can't follow each other in Hindi: two vowel signs, a vowel sign after a halant or at the start, and
// letters of another alphabet ("নवाचार"; English ones are looked after in letters.mjs)
const BROKEN = /[\u093e-\u094c][\u093e-\u094c]|\u094d[\u093e-\u094c\u0901-\u0903]|^[\u0901-\u0903\u093e-\u094d]|[^\p{Script=Devanagari}\p{Script=Latin}\p{N}\p{Script=Inherited}\u200c\u200d]/u;

// ---------- a wrong word is replaced by the article's own ----------
const oneOf = (groups) => (a, b) => a === b || groups.some((g) => g.includes(a) && g.includes(b));
// Letters that sound nearly the same
const alike = oneOf(["कखगघ", "चछजझ", "टठडढतथदध", "पफबभव", "शषस", "नणङञ", "अआऑओऔ", "इई", "उऊ", "एऐ"]);
// … and those that are mixed up in writing: "रिक्षा" = "रिक्शा" (but "भुलाकर" is not "बुलाकर")
const mixedUp = oneOf(["शषस", "नणङञ", "बव", "तट", "थठ", "दड", "धढ", "अआ", "ऑओऔ", "इई", "उऊ", "एऐ"]);
const TOKEN = /[\p{L}\p{M}\p{N}\u200c\u200d]+/gu; // (a letter of another alphabet inside a word belongs to it: "নवाचार")
const DEVA = /[\u0904-\u0939]/;
const tokens = (s) => String(s || "").normalize("NFC").match(TOKEN) || [];
const NUMBER = /\p{N}/u; // "22वीं किस्त" is not "23वीं किस्त"
const SMALL = new Set("का की के को में से पर और है हैं था थी थे ने एक यह वह भी तो ही व या कि जो इस उस इन उन कर रहा रहे रही गया गई गए हो हुआ हुई हुए लिए तक साथ बाद क्या कब कहां कैसे क्यों कौन किस".split(" "));
const VERB = /(?:[ेए]ग[ाी]|[ेए]ंग[ेी]|[ूऊ]ंग[ाी]|ओगे|त[ाेी]|ीं|कर|न[ाेी])$/;
// The numbers in words from 11 to 99: "पैंतालीस" is not "पैंतीस"
const COUNT = new Set(
  ("ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस " +
    "पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन " +
    "चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर " +
    "सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे " +
    "सत्तानवे अट्ठानवे निन्यानवे").split(" ").map((w) => variant(fold(w))),
);

// May w be replaced by the article's word o? besides: they have the same neighbour, here and in the article
function mayReplace(w, o, besides) {
  const d = slip(w, o);
  if (!d) return 0;
  const long = Math.min(w.length, o.length) > 5;
  const [first, last] = [w[0] === o[0], w.at(-1) === o.at(-1)];
  if (BROKEN.test(w)) return alike(w[0], o[0]) || long || besides ? d : 0;
  const [a, b] = [bones(w), bones(o)];
  if (first && a === b && VERB.test(w) && VERB.exec(w)[0] === VERB.exec(o)?.[0]) return 0; // "रुकेगा" and "रोकेगा" are two verbs
  if (/[वब]ीर$/.test(w) && /वार$/.test(o)) return 0; // a man's name, "सोमवीर", is not "सोमवार"
  // in the middle of a long word one vowel sign is different (in a very long one: some), or two letters have changed places
  if (long && first && last && (a === b ? d === 1 || a.length > 4 : swapped(a, b))) return d;
  // one letter was mixed up with another one
  const like = (c, i) => mixedUp(c, o[i]) || (i === w.length - 1 && /[कग]/.test(c) && /[कग]/.test(o[i])); // ("नाबालिक")
  if (long && d === 1 && w.length === o.length && [...w].every(like)) return d;
  // everything else ("अंतिग दौर", "अंतिम दौर") only next to the same word: "मंडलवार" is not "मंगलवार"
  return besides && alike(w[0], o[0]) ? d : 0;
}

// Puts the damaged words of a story's Hindi texts right (a is changed). own: the article, in the source's own words.
// Returns the changes: [[wrong, right], …]
export function fixWords(a, own, words) {
  if (!a?.hi || !words.enough) return [];
  const mine = new Map(); // folded -> { as: as the article writes it, times, by: its neighbours there, but not very common ones }
  const common = (n) => SMALL.has(n) || words.seen.get(variant(n)) >= 500; // ("रुपये", "लाख", "कुमार")
  const list = tokens(own);
  const small = list.map(fold);
  list.forEach((as, i) => {
    if (!DEVA.test(as)) return;
    const m = mine.get(small[i]) || { as, times: 0, by: new Set() };
    m.times++;
    for (const [side, n] of [["<", small[i - 1]], [">", small[i + 1]]]) if (n && !common(n)) m.by.add(side + n);
    mine.set(small[i], m);
  });
  const mineToo = new Set([...mine.keys()].map(variant));
  const changes = new Map();
  const right = (raw, left, next) => {
    if (!DEVA.test(raw) || NUMBER.test(raw)) return raw;
    const w = sureForm(raw);
    const f = fold(w);
    const v = variant(f);
    if (f.length < 4 || COUNT.has(v) || mineToo.has(v) || isKnown(v, words)) return w;
    let best;
    for (const [o, m] of mine) {
      if (Math.abs(o.length - f.length) > 3) continue;
      const d = mayReplace(f, o, m.by.has(`<${left}`) || m.by.has(`>${next}`));
      if (!d) continue;
      const seen = words.seen.get(variant(o)) || 0;
      if (Math.max(m.times, seen) < 2) continue; // (the article's own word can be a slip, too)
      const same = bones(f) === bones(o) ? 0 : 0.5; // ("सतकार" is nearer to "सत्कार" than to "सरकार")
      if (!best || d + same < best.d || (d + same === best.d && seen > best.seen)) best = { d: d + same, seen, as: m.as };
    }
    return best ? best.as : w;
  };
  const fix = (text) => {
    const s = String(text ?? "").normalize("NFC");
    const near = tokens(s).map(fold);
    let i = -1;
    let changed = false;
    const better = s.replace(TOKEN, (raw) => {
      i++;
      const now = right(raw, near[i - 1], near[i + 1]);
      if (now === raw) return raw;
      changes.set(raw, now);
      changed = true;
      return now;
    });
    return changed ? better : text;
  };
  const { hi } = a;
  if (hi.h) hi.h = fix(hi.h);
  if (hi.q) hi.q = hi.q.map(fix);
  if (hi.p) hi.p = hi.p.map((point) => point.map(fix));
  for (const k in a.place) a.place[k] = fix(a.place[k]); // ("Where?")
  return [...changes];
}

// ---------- Hindi names of places ----------
// Is a name only another spelling of the right one, or a slip of it? ("पश्चिम बर्द्धमान" and "पश्चिम बर्धमान", not "नई दिल्ली" and "दिल्ली")
export function sameName(name, right) {
  const [a, b] = [name, right].map((x) => tokens(x).map((w) => variant(fold(w))));
  if (a.join("") === b.join("")) return true; // "संतकबीरनगर" and "संत कबीर नगर"
  return a.length === b.length && a.every((w, i) => w === b[i] || letters(w, b[i]) === 1 || slip(w, b[i]) > 0);
}
// Is it another place's name? Only the right one sounds like the English name ("Bilari": "बिलारी", not "बिल्सी")
const elsewhere = (name, right, english) => right && sound(right) === sound(english) && sound(name) !== sound(english) && !tokens(name).some((w) => tokens(right).includes(w));
// The Hindi name of a town or tehsil is learned from the first story about it, and the AI can have misspelled it there
// ("गीरखनुन" for Gorakhpur). When most of the stories write another name, and the news websites don't disagree, that one is
// used. A district's name comes from the official list. The stories get these names instead of other spellings and of garbled
// ones. Returns { names, stories }: how many were changed.
export function settleNames(db, words) {
  const placesOf = ({ loc: l, a }) => {
    const [p, d] = [a?.place, `${l?.s}/${l?.d}`];
    return p && l?.d ? [["district_hi", d], ["tehsil_hi", l.t && `${d}/${l.t}`], ["local_hi", l.l && `${d}/${l.l}`]].filter(([k, key]) => key && p[k]) : [];
  };
  const votes = {};
  const written = db.stories.filter((s) => s.s === "ok");
  for (const s of written) {
    for (const [k, key] of placesOf(s)) {
      const name = (s.a.place[k] = sureForm(s.a.place[k]));
      const [st, d, town] = key.split("/");
      const vote = town ? learnedName(st, d, town, name) : name;
      if (vote) ((votes[key] ||= {})[vote] ||= []).push(s);
    }
  }
  const seen = (name) => Math.min(...tokens(name).map((w) => words.seen.get(variant(fold(w))) || 0));
  const sure = new Map(); // place -> the name nearly everybody uses
  let names = 0;
  // (a slip of the AI that was learned: ", खजुरिया", "पु पुन्हाना", "साैंख")
  for (const [key, was] of Object.entries(db.names)) {
    const name = sureForm(was).replace(/^[\s,]+|^(\S{1,2}) (?=\1)/g, "");
    if (name === was) continue;
    db.names[key] = name;
    names++;
  }
  for (const key of new Set([...Object.keys(db.names), ...Object.keys(votes)])) {
    const was = db.names[key];
    const [st, d, town] = key.split("/");
    const official = districtName(st, d, "hi");
    if (!town) {
      if (official) sure.set(key, official);
      continue;
    }
    const [[top, n] = [was, 0], [, second] = ["", 0]] = Object.entries(votes[key] || {}).map(([name, by]) => [name, by.length]).sort((a, b) => b[1] - a[1]);
    let now = was || top;
    // (one story can have two votes: its tehsil and its place. So a name that sounds right is never replaced by one that doesn't)
    if (n > 2 * second && ((was && elsewhere(was, top, town)) || (n > 1 && (!was || (seen(top) >= seen(was) && !elsewhere(top, was, town)))))) sure.set(key, (now = top));
    // a town that its district is named after is written like the district ("इंफाल", "इंफाल पश्चिम")
    const like = town === d ? sameName(now, official) && official : tokens(official).find((w) => variant(fold(w)) === variant(fold(now)));
    if (like) sure.set(key, (now = like));
    if (now === was) continue;
    db.names[key] = now;
    names++;
  }
  // A name in a story that no news website writes, and no other place of the district has, is garbled: "कन्नामयंल" for Kanayannur.
  // (When it is a real name, the story's English name can be the wrong one.)
  const places = new Set(Object.entries(db.names).map(([key, name]) => `${key.split("/", 2).join("/")} ${name}`));
  let stories = 0;
  for (const s of written) {
    for (const [k, key] of placesOf(s)) {
      const name = s.a.place[k];
      const right = sure.get(key) || db.names[key];
      const garbled = () => elsewhere(name, right, s.a.place[k.slice(0, -3)]) && !seen(name) && !places.has(`${key.split("/", 2).join("/")} ${name}`);
      if (!right || name === right || !((sure.has(key) && sameName(name, right)) || garbled())) continue;
      s.a.place[k] = right;
      stories++;
    }
  }
  return { names, stories };
}
