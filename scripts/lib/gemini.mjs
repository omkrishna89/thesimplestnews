// Google Gemini (free tier):
//  - sorts new headlines into the site's groups (cheap: many headlines in one request), and
//  - writes, for a batch of stories, in Hindi AND English: the story in 3-4 sentences that the site prints as one
//    paragraph, the shortest simple headline and short answers to 15 questions, plus groups, place and importance.
// The site shows only news in its groups (config/groups.json); "other" = none of them.
import { hindiDates, inHindi, isNotSaid, NOT_SAID, QUESTIONS, WHEN, withDate } from "./answers.mjs";
import { plainWords } from "./plain-words.mjs";
import { PROOF_SCHEMA, proofText, readProof } from "./proof.mjs";
import { EXAMPLE_GROUP, KINDS, REPLY, RULES, groupsText, readGroups } from "./same.mjs";
import { TZ, config, log, sleep } from "./util.mjs";

export { NOT_SAID, QUESTIONS };
const SCOPES = ["local", "tehsil", "district", "state", "country", "world"];

const site = config("site.json");
const GROUP_LIST = config("groups.json").list;
const GROUPS = GROUP_LIST.map((g) => g.slug);
export const OTHER = "other";
const CHOICES = [...GROUPS, OTHER];
// The same rules for sorting and for writing, so Gemini doesn't sort a story in and then find it out after writing it
const NOT_OURS = "cricket or other sports, films, TV and celebrities, other crime (theft, murder, fights) and police and court cases that are not about fraud, accidents and disasters, war, terror attacks and the army, festivals, fairs, temples and religion, horoscope, weather and pollution, jobs, recruitment and exam results, schools, colleges and admissions, health, hospitals and diseases, cars and bikes, gold and silver prices";
const POLITICS = `"politics" = elections, political parties, politicians and the laws and government decisions they make — not police work, festival arrangements, wars abroad or the army. "scams" = frauds that cheat people (online, cyber, bank, UPI, OTP, fake calls, 'digital arrest', job, loan and investment scams, chit funds), fraudsters caught, warnings on how to stay safe, big money scams, bank-loan frauds, government scams and corruption cases. A story about a scam or fraud goes ONLY into "scams", never into another group as well. "govt-schemes" = only a named scheme, subsidy, pension, ration, waiver of bills or loans, or benefit that people can get — not roads, trains, buildings, offices, services for officials, laws, quotas, arrests or yearly reports. The weather and gold prices are "other" also when farmers, markets or shares are named with them`;
const KEY = process.env.GEMINI_API_KEY || "";
const BASE = process.env.GEMINI_BASE || "https://generativelanguage.googleapis.com/v1beta";
const MODELS = (process.env.GEMINI_MODEL ? process.env.GEMINI_MODEL.split(",") : site.gemini.models).map((m) => m.trim()).filter(Boolean);

export class QuotaError extends Error {}
export const PRIMARY = MODELS[0]; // the model the free limit is planned for; the others only stand in when it is busy
// Another model finds out which reports tell the same news (sortReports below): it has a free limit of its own
export const JUDGES = (process.env.GEMINI_JUDGES ? process.env.GEMINI_JUDGES.split(",") : site.gemini.judges || []).map((m) => m.trim()).filter(Boolean);
// Models whose free limit for today is used up, with the limit Google gave (e.g. 500 requests a day)
const dailyLimits = new Map();
export const dailyLimitOf = (model) => dailyLimits.get(model);
export const hasKey = () => !!KEY;

// The order Gemini writes in: first the group (a story for none of the site's groups is not written at all), then in
// each language the hard words, the points (telling the story), and from them the headline and the answers. Readers don't
// see the points' labels: the site prints the sentences one after the other as a paragraph. What was tested on 26 December
// 2026 with 22 stories, and is therefore not asked for: points without labels (less simple, and many of the Hindi answers
// came back in English), and sentences that "go on from the one before" (48 and 53 wrong details instead of 29: made-up
// reasons and speakers, numbers that count something else)
const ASKED = ["what", "who", "whom", "whose", "when", "why", "which", "where", "how", "how_many", "how_much", "how_long", "how_often", "how_far", "how_old"];
const TEXT_ORDER = ["easy", "points", "h", ...ASKED];
const STORY_ORDER = ["n", "title", "groups", "day_said", "hi", "en", "importance", "scope", "country", "state", "district", "tehsil", "place", "spot", "place_hi", "tehsil_hi", "district_hi", "state_hi", "country_hi", "spot_hi", "same_as", "left"];
const answerSchema = {
  type: "OBJECT",
  properties: {
    easy: { type: "ARRAY", maxItems: 6, items: { type: "STRING" } }, // the text's hard words -> everyday words, right before they are needed
    points: {
      type: "ARRAY",
      items: { type: "OBJECT", properties: { text: { type: "STRING" }, label: { type: "STRING" } }, required: ["text", "label"], propertyOrdering: ["text", "label"] }, // the sentence first, then a label that fits it
    },
    h: { type: "STRING" },
    ...Object.fromEntries(ASKED.map((q) => [q, { type: "STRING" }])),
  },
  required: TEXT_ORDER,
  propertyOrdering: TEXT_ORDER,
};

const SCHEMA = {
  type: "OBJECT",
  properties: {
    stories: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          n: { type: "INTEGER" },
          title: { type: "STRING" }, // the first words of the story's title: so its text is about this story, and no other one of the request
          day_said: { type: "STRING" }, // the text's own words for the day of the event, so that "when" is never the website's stamp
          hi: answerSchema,
          en: answerSchema,
          groups: { type: "ARRAY", minItems: 1, maxItems: 3, items: { type: "STRING", enum: CHOICES } },
          importance: { type: "INTEGER" },
          scope: { type: "STRING", enum: SCOPES },
          country: { type: "STRING" },
          state: { type: "STRING" },
          district: { type: "STRING" },
          tehsil: { type: "STRING" },
          place: { type: "STRING" },
          spot: { type: "STRING" },
          place_hi: { type: "STRING" },
          tehsil_hi: { type: "STRING" },
          district_hi: { type: "STRING" },
          state_hi: { type: "STRING" },
          country_hi: { type: "STRING" },
          spot_hi: { type: "STRING" },
          same_as: { type: "INTEGER" }, // (not used any more: same.mjs compares all stories. It stays, because the request was tested with it)
          left: { type: "INTEGER" }, // a countdown: without it Gemini sometimes stopped after a few of the stories
        },
        required: STORY_ORDER,
        propertyOrdering: STORY_ORDER,
      },
    },
  },
  required: ["stories"],
};

// The 15 questions, and what belongs in each answer
const QUESTION_RULES = {
  what: "what happened",
  who: "the people, party, company or office that did it",
  whom: "the people it was done to, or who gain or lose by it",
  whose: 'what belongs to whom here, always as "owner + thing": "the farmers\' land", "the teacher\'s money", "Tata Steel\'s lease" (never just a topic like "government policy" or "the stock market")',
  when: 'the day in "day_said", always with its date and without the year: "Tuesday, 22 December", never just "on Tuesday". Work the date out with the calendar: "today" is the day in the line "Published", "on Tuesday" the last Tuesday before it. When it is only the day on which something was announced or said, write that: "announced on Tuesday, 22 December". "" when "day_said" is ""',
  why: "the reason",
  which: 'the exact name of the scheme, law, party, company, product or office; in Hindi this name too is in Hindi letters: "भारतीय जनता पार्टी (BJP)", "दिल्ली फायर सर्विस"',
  where: 'the place in a few words (several places: name them all, "Bihar and Jharkhand"); the website itself adds tehsil, district, state and country',
  how: "the way it happened or the way it works",
  how_many: 'a count of people or things: "39 village heads, 35 of them Gen Z" (never days, years, money or a number like "216th")',
  how_much: 'money, a price, a share or a percentage: "₹1,500 crore", "up 3%"',
  how_long: 'a length of time or a last date: "3 years", "until 31 March" (never the age of something)',
  how_often: 'only for something that repeats: "every year", "for the third time this month"',
  how_far: 'a distance, or how much of a job is done: "12 km from Jaipur", "60% of the bridge is ready"',
  how_old: 'the age of a person or a thing: "24 years old", "a 100-year-old bridge"',
};

const SYSTEM = `You are the editor of "The Simplest News", an Indian news website for people who read on their phones. You explain every story in Hindi and in English in the simplest and shortest words, the way you would tell it to a friend who has heard nothing about it.

"title" = the first 4 words of the story's line "Title", copied exactly. Everything that follows in this entry is about this one story.

1. "groups": 1 to 3 groups from the list, best first. ${POLITICS}. A story that fits none of the groups (for example ${NOT_OURS}) gets ["${OTHER}"], and nothing more is written about it: [] for "easy" and "points", "" for every other text, 0 for numbers (but it keeps its entry). (Only when the story has a line "Always write" do you write it all the same.) Every story that has a group is written completely, also when its text is short.

"day_said" = the exact words of the text that tell on which day or date the event happens, copied from it ("on Tuesday", "गुरुवार को", "in 2017"), or "" when the text does not tell it. Website stamps ("Published", "Updated", "अपडेटेड") do not count.

Then write in Hindi ("hi") and in English ("en"), each in this order:

"easy" = first look for the 3 to 6 hardest words, phrases and short forms of the text: the ones a 10-year-old would ask about (newspaper, office, court, money and technical language), never words that everybody knows ("snowfall", "शादी"). For each write "hard word = the everyday words you will use instead", with the everyday words in the language you are writing in: "liquidity deficit = shortage of cash", "mulling = thinking about", "अर्थदंड = fine", "DDC = a senior district officer" (Hindi: "liquidity deficit = पैसे की कमी", "अर्थदंड = जुर्माना"). In everything that follows only the right side may appear, never the left side.
2. "points": the whole story in 4 points (3 when there is no more to tell, 2 when the text is just a sentence or two, 1 when only the headline is known). Together they tell what happened, how it came to this, why it matters to people, and what is still open or comes next. No point says again what another one says.
   "text" = ONE sentence of 10 to 25 words, the way you would say it aloud to a friend, with the real names, numbers and places. Put ** around the one or two most important names or numbers in it.
   "label" = the question in the reader's head that this sentence answers, in 2 to 6 words made for this story and always with a question word: "Why banks are short of cash", "What a pump costs", "What China says", "How they fooled her", "Who has to pay" (Hindi: "बैंकों में पैसा क्यों घटा", "पंप कितने का है", "चीन ने क्या कहा", "कैसे ठगा"). Write the sentence first, read it again, and name what it really tells. Only the first label is the same in every story: "What happened" (Hindi: "क्या हुआ"). A label is wrong when its sentence does not answer it, or when it could stand in any story ("Key points", "Details", "Current situation", "The reaction", "मुख्य बातें", "महत्व").
3. "h": the shortest possible headline: English at most 8 words, Hindi at most 10 words. It says what happened, and never more than the text: what is planned, hoped for, demanded or claimed stays so ("may", "wants", "says"), and every number, deal and decision in it stands in the text. It is still true when somebody reads only the headline: of several separate cases it tells one, and nobody in it does, makes or says what the text doesn't tell. No clickbait, no "BREAKING", no question.
4. Short answers to these 15 questions (in Hindi inside "hi", in English inside "en"), each in as few words as possible (at most 12), with the exact names and numbers:
${ASKED.map((q) => `   ${q} = ${QUESTION_RULES[q]}`).join("\n")}
   Answer every question that the text answers (mostly 8 to 12 of them). When the text does not say it, or the question does not fit the story, write "": an empty answer is right, a guessed or forced one is wrong. Never put the same fact into two of the "how" answers.

How you write:
5. Never shorten the newspaper's sentences. Understand the story first, then tell it as you would tell a 10-year-old: short words, and who does what. "The company earned less than last year", not "revenue declined year-on-year"; "The two countries will trade more", not "to strengthen bilateral trade ties"; "The police are still looking for him", not "efforts are underway to nab the accused"; "so that fewer people fall ill", not "to mitigate health risks". Hindi: "कंपनी की कमाई घटी", not "राजस्व में गिरावट दर्ज की गई"; "पुलिस उसे ढूंढ रही है", not "गिरफ्तारी के प्रयास जारी हैं"; "कोर्ट ने उसकी बात नहीं मानी", not "याचिका खारिज कर दी".
   Turn newspaper and office words into everyday words. English: "strict", not "stringent"; "short of cash", not "facing a liquidity deficit"; "made in India", not "indigenous"; "court case", not "prosecution"; "law", not "legislation"; "following the rules", not "compliance"; "strongly criticised", not "denounced"; "bad for", not "detrimental to"; "buy 70% of", not "acquire a 70% stake in"; "from", not "under the aegis of"; "thinking about", not "mulling"; "expect it to rise", not "bullish"; "gets tough on", not "cracks the whip on"; "limit", not "curb"; "fell by 786 points", not "shed 786 points"; "stopped", not "halted". Hindi: "जुर्माना", not "अर्थदंड"; "मुकदमा", not "अभियोजन"; "मंज़ूरी", not "स्वीकृति"; "बदलाव", not "संशोधन"; "नियम", not "प्रावधान"; "मकसद", not "उद्देश्य"; "कम से कम", not "न्यूनतम"; "रकम", not "धनराशि"; "दोनों देशों के रिश्ते", not "द्विपक्षीय संबंध"; "सबकी सहमति से", not "सर्वसम्मति से"; "की ओर से", not "के तत्वावधान में"; "शुरू हुआ", not "शुभारंभ हुआ"; "बड़ा अस्पताल बनाना", not "उच्चीकरण"; "कमाई", not "राजस्व" or "रेवेन्यू"; "बढ़त", not "ग्रोथ"; "बाकी", not "लंबित".
   A name of an office or scheme, a money or science word or a short form that has to stay is explained in brackets the first time, in 2 to 5 everyday words: "sarpanches (village heads)", "FPIs (foreign investors)", "western disturbance (rain clouds from the west)"; Hindi: "रेपो रेट (जिस ब्याज पर बैंक RBI से उधार लेते हैं)", "DDC (जिले का बड़ा अफसर)". What everybody knows (PM, MLA, UPI, GST, BJP) needs no brackets. Round long numbers: "₹1,214 crore", not "₹1,214.33 crore". An amount keeps its currency (never turn dollars into rupees) and its size in both languages: "30 लाख" is "30 lakh" in English (never "30 million"), "1.5 million" is "15 लाख" and "$2 billion" is "2 अरब डॉलर" in Hindi.
6. Hindi = spoken Hindi, written fresh and not translated word for word from the English. Everything in it is in Hindi letters, places and amounts too: "नई दिल्ली", "5 करोड़ रुपये" (only short forms like IPL, UPI, GST, AI stay as they are). Names are spelled as Hindi newspapers spell them.
7. Use only facts that the story's text says. Never guess, and never add names, numbers, dates or background that you know from elsewhere (only what a word or a short form means may come from you). What somebody claims stays their claim ("Ranka says", "police say"). A person has the office that the text gives ("CM" = Chief Minister), also when you remember another one: offices have changed since you learned them. When the text gives none, write only the name. Write in your own words: never copy a sentence from the story.

About the story:
8. Place of the event in English standard spelling: "country", "state", "district" (official current district name, e.g. Prayagraj, Gurugram, Kanpur Nagar), "tehsil" (the tehsil or block: ONLY when the story names it or you are certain which tehsil the place is in — never guess), "place" (the most specific place: village, town, city or area), "spot" (the exact spot inside the place when the story names one: a building, office, hospital, school, road or market, e.g. "Sadar Hospital", "NH-27 near Ramnagar"). Use "" when unknown or not named. "place_hi", "tehsil_hi", "district_hi", "state_hi", "country_hi" and "spot_hi": the same names in Hindi (Devanagari).
9. "importance" 1-10: 9-10 = huge news for all India; 7-8 = big national or state news; 4-6 = normal news; 1-3 = small local or minor news.
10. "scope": where the news matters: local (one village, town or city area), tehsil, district, state, country (all India), world (outside India).
11. "same_as": if a story is about the same event as an earlier story number in this batch, give that number, else 0.
12. "left": how many stories are still to be written after this one. With 12 stories the first entry has 11, the next one 10, and the last one 0. You are not finished before an entry has 0.

Last check, before you answer: read every sentence once more. Would a 10-year-old ask "what does that word mean?" Then say it in other words, or explain it in brackets. Does a word from the left side of "easy" still stand in your text? Replace it. Does each label ask exactly what its own sentence answers? Is every Hindi answer in Hindi letters, names of people, parties and offices too? Is every name, number and day in the story's text?

Reply with JSON {"stories":[...]} with exactly one entry for every story, using its number "n"; the last entry has "left": 0.`;

// Invented stories with their complete answers, two from English newspapers and two from Hindi ones, about a scheme, a
// scam, the share market and a court: they show the style (above all how hard news is told simply), and the exact shape
// of the answer. Their names occur nowhere else: in December 2026 they were "Sushila Verma", "Meena Devi" and "Sonapur",
// and the first one became the victim of a real fraud, the last one took the place of the town of Sonpur. A text with one
// of these names is not used (clean)
const EXAMPLE_NAMES = /Ratanvan|रतनवन|Tejvan|तेजवन|Tarulata|तरुलता|Bijlani|बिजलानी|Damyanti|दमयंती|Kolhatkar|कोल्हटकर/i;
const EXAMPLE_STORIES = [
  {
    sourceName: "Example Times",
    publishedIST: "Thursday 5 March 2026, 9:10 am",
    title: "Ratanvan cabinet clears 40,000 solar irrigation pumps at 90% subsidy",
    text: "The Ratanvan cabinet on Wednesday accorded approval to the installation of 40,000 solar-powered irrigation pumps under its Solar Pump Scheme with a view to ending cultivators' dependence on diesel. The unit cost is ₹2.04 lakh, of which the beneficiary will remit ₹20,400, the remainder being borne by the exchequer. Priority will be accorded to cultivators holding less than five acres; the application window closes on 31 March. Leader of Opposition Tarulata Bijlani alleged that merely 6,000 of the 25,000 pumps sanctioned last year have been installed.",
  },
  {
    sourceName: "Example Patrika",
    publishedIST: "Thursday 5 March 2026, 8:05 am",
    title: "तेजवन: सीबीआई अधिकारी बनकर सेवानिवृत्त शिक्षिका से 18.40 लाख की ठगी, दो अभियुक्त गिरफ्तार",
    text: "Published by: डेस्क Updated Wed, 04 Mar 2026 06:12 PM IST. साइबर अपराधियों ने स्वयं को सीबीआई अधिकारी बताकर 68 वर्षीय सेवानिवृत्त शिक्षिका दमयंती कोल्हटकर को तीन दिन तक वीडियो कॉल पर निगरानी में रखा और 18.40 लाख रुपये की धनराशि विभिन्न खातों में हस्तांतरित करा ली। पुलिस ने प्राथमिकी दर्ज कर दो अभियुक्तों को गिरफ्तार किया है तथा 6.10 लाख रुपये की राशि फ्रीज कराई है। थाना प्रभारी ने कहा कि कोई भी एजेंसी वीडियो कॉल पर गिरफ्तारी नहीं करती; ठगी होने पर अविलंब 1930 पर सूचित करें।",
  },
  {
    sourceName: "Example Markets",
    publishedIST: "Thursday 5 March 2026, 7:40 pm",
    title: "SEBI mulls easing disclosure norms for FPIs to stem persistent outflows",
    text: "Capital markets regulator SEBI on Monday floated a consultation paper on rationalising disclosure norms for foreign portfolio investors (FPIs) in a bid to stem persistent outflows. Under the extant framework, FPIs with an equity exposure above ₹40,000 crore are mandated to furnish granular details of their beneficial owners; the threshold is proposed to be raised to ₹90,000 crore. FPIs offloaded equities worth ₹31,462 crore in February, the steepest monthly outflow in two years. Analysts are bullish on the move, but transparency advocates cautioned that it could facilitate round-tripping of domestic money. Comments have been invited till 20 March.",
  },
  {
    sourceName: "Example Samachar",
    publishedIST: "Thursday 5 March 2026, 6:20 am",
    title: "रतनवन भूमि अधिग्रहण अध्यादेश पर सुप्रीम कोर्ट की अंतरिम रोक, राज्य सरकार से चार सप्ताह में जवाब तलब",
    text: "सर्वोच्च न्यायालय ने मंगलवार को रतनवन सरकार के भूमि अधिग्रहण अध्यादेश के क्रियान्वयन पर अंतरिम रोक लगा दी। पीठ ने याचिकाकर्ता किसान संगठन की दलीलों को प्रथम दृष्टया उचित मानते हुए राज्य सरकार से चार सप्ताह में जवाब तलब किया है। अध्यादेश में औद्योगिक गलियारे हेतु भूस्वामियों की सहमति के बिना 18 गांवों की 1,240 हेक्टेयर भूमि अधिग्रहीत करने का प्रावधान है, जिससे लगभग 9,000 परिवार प्रभावित होंगे। महाधिवक्ता ने कहा कि परियोजना से 25,000 लोगों को रोजगार मिलेगा। अगली सुनवाई 7 अप्रैल को नियत है।",
  },
];
const EXAMPLE_ANSWERS = [
  {
    n: 1,
    title: "Ratanvan cabinet clears 40,000",
    groups: ["govt-schemes", "farming"],
    day_said: "on Wednesday",
    hi: {
      easy: ["accorded approval = मंज़ूरी दी", "cultivator = किसान", "beneficiary = जिसे पंप मिलेगा", "remit = देना", "borne by the exchequer = सरकार देगी"],
      points: [
        { text: "**रतनवन** सरकार किसानों को खेत सींचने के लिए **40,000 सोलर पंप** देगी, ताकि उन्हें डीज़ल न खरीदना पड़े।", label: "क्या हुआ" },
        { text: "एक पंप करीब 2 लाख रुपये का है: किसान सिर्फ **20,000 रुपये** देगा, बाकी पैसा सब्सिडी (सरकारी मदद) से आएगा।", label: "किसान कितना देगा" },
        { text: "पहले 5 एकड़ से कम ज़मीन वाले किसानों को मिलेगा, और वे **31 मार्च** तक फॉर्म भर सकते हैं।", label: "पंप पहले किसे मिलेगा" },
        { text: "विपक्ष की नेता **तरुलता बिजलानी** कहती हैं कि पिछले साल के 25,000 पंपों में से सिर्फ 6,000 ही लगे हैं।", label: "पिछले साल क्या हुआ था" },
      ],
      h: "किसानों को मिलेंगे 40,000 सस्ते सोलर पंप",
      what: "किसानों को कम दाम में सोलर पंप मिलेंगे",
      who: "रतनवन सरकार",
      whom: "किसान, पहले कम ज़मीन वाले",
      whose: "रतनवन सरकार की योजना",
      when: "बुधवार, 4 मार्च को मंज़ूरी मिली",
      why: "ताकि किसानों को डीज़ल न खरीदना पड़े",
      which: "सोलर पंप योजना",
      where: "रतनवन",
      how: "किसान फॉर्म भरेगा और दसवां हिस्सा देगा",
      how_many: "40,000 पंप",
      how_much: "2 लाख रुपये का पंप 20,000 रुपये में",
      how_long: "31 मार्च तक फॉर्म भर सकते हैं",
      how_often: "",
      how_far: "",
      how_old: "",
    },
    en: {
      easy: ["accorded approval = said yes", "cultivator = farmer", "beneficiary = the farmer who gets a pump", "remit = pay", "borne by the exchequer = paid by the government"],
      points: [
        { text: "The **Ratanvan** government will give farmers **40,000 solar pumps** to water their fields, so that they no longer need diesel.", label: "What happened" },
        { text: "A pump costs about ₹2 lakh: the farmer pays only **₹20,000** and the rest comes as a subsidy (help from the government).", label: "What a farmer pays" },
        { text: "Farmers with less than 5 acres of land come first, and they can apply until **31 March**.", label: "Who gets a pump first" },
        { text: "Opposition leader **Tarulata Bijlani** says only 6,000 of the 25,000 pumps promised last year have been put in.", label: "How it went last year" },
      ],
      h: "Farmers to get 40,000 cheap solar pumps",
      what: "Farmers will get solar pumps at a low price",
      who: "The Ratanvan government",
      whom: "Farmers, those with little land first",
      whose: "The Ratanvan government's scheme",
      when: "Approved on Wednesday, 4 March",
      why: "So that farmers no longer have to buy diesel",
      which: "Solar Pump Scheme",
      where: "Ratanvan",
      how: "The farmer applies and pays a tenth of the price",
      how_many: "40,000 pumps",
      how_much: "₹20,000 for a pump that costs ₹2 lakh",
      how_long: "Farmers can apply until 31 March",
      how_often: "",
      how_far: "",
      how_old: "",
    },
    importance: 6,
    scope: "state",
    country: "India",
    state: "Ratanvan",
    district: "",
    tehsil: "",
    place: "",
    spot: "",
    place_hi: "",
    tehsil_hi: "",
    district_hi: "",
    state_hi: "रतनवन",
    country_hi: "भारत",
    spot_hi: "",
    same_as: 0,
  },
  {
    n: 2,
    title: "तेजवन: सीबीआई अधिकारी बनकर",
    groups: ["scams"],
    day_said: "",
    hi: {
      easy: ["सेवानिवृत्त = रिटायर्ड", "निगरानी में रखा = कॉल से हटने नहीं दिया", "धनराशि = पैसे", "फ्रीज कराई = बैंक में रुकवाई", "अभियुक्त = पकड़े गए लोग", "अविलंब = तुरंत"],
      points: [
        { text: "तेजवन में ठगों ने 68 साल की रिटायर्ड टीचर **दमयंती कोल्हटकर** से **18.4 लाख रुपये** ठग लिए।", label: "क्या हुआ" },
        { text: "ठगों ने खुद को **CBI** (देश की बड़ी जांच एजेंसी) का अफसर बताया और तीन दिन तक उन्हें वीडियो कॉल से हटने नहीं दिया।", label: "टीचर को कैसे ठगा" },
        { text: "पुलिस ने **दो लोगों** को पकड़ा है और 6.1 लाख रुपये बैंक में ही रुकवा दिए हैं।", label: "कितना पैसा बचा" },
        { text: "पुलिस कहती है कि कोई अफसर वीडियो कॉल पर गिरफ्तार नहीं करता, ठगी हो तो तुरंत **1930** पर फोन करें।", label: "ऐसी कॉल आए तो क्या करें" },
      ],
      h: "नकली CBI अफसरों ने टीचर से 18.4 लाख ठगे",
      what: "रिटायर्ड टीचर से 18.4 लाख रुपये की ठगी",
      who: "खुद को CBI अफसर बताने वाले ठग",
      whom: "68 साल की रिटायर्ड टीचर दमयंती कोल्हटकर",
      whose: "दमयंती कोल्हटकर के पैसे",
      when: "",
      why: "",
      which: "",
      where: "तेजवन",
      how: "वीडियो कॉल पर खुद को CBI अफसर बताकर",
      how_many: "2 लोग पकड़े गए",
      how_much: "18.4 लाख रुपये गए, 6.1 लाख रुके",
      how_long: "3 दिन तक वीडियो कॉल पर रखा",
      how_often: "",
      how_far: "",
      how_old: "टीचर 68 साल की हैं",
    },
    en: {
      easy: ["सेवानिवृत्त = retired", "निगरानी में रखा = did not let her leave the call", "धनराशि = money", "फ्रीज कराई = stopped in the bank", "अभियुक्त = the people caught", "अविलंब = at once"],
      points: [
        { text: "Cheats took **₹18.4 lakh** from **Damyanti Kolhatkar**, a 68-year-old retired teacher in Tejvan.", label: "What happened" },
        { text: "They said they were from the **CBI** (India's top crime agency) and did not let her leave a video call for three days.", label: "How they cheated her" },
        { text: "The police have caught **two people** and stopped ₹6.1 lakh in the bank before it was gone.", label: "How much was saved" },
        { text: "No officer arrests anyone on a video call, the police say: if you are cheated, call **1930** at once.", label: "What to do if they call" },
      ],
      h: "Fake CBI officers cheat teacher of ₹18.4 lakh",
      what: "A retired teacher was cheated of ₹18.4 lakh",
      who: "Cheats who said they were CBI officers",
      whom: "Damyanti Kolhatkar, a 68-year-old retired teacher",
      whose: "Damyanti Kolhatkar's money",
      when: "",
      why: "",
      which: "",
      where: "Tejvan",
      how: "They posed as CBI officers on a video call",
      how_many: "2 people caught",
      how_much: "₹18.4 lakh taken, ₹6.1 lakh stopped",
      how_long: "Kept on the video call for 3 days",
      how_often: "",
      how_far: "",
      how_old: "The teacher is 68",
    },
    importance: 4,
    scope: "district",
    country: "India",
    state: "",
    district: "",
    tehsil: "",
    place: "Tejvan",
    spot: "",
    place_hi: "तेजवन",
    tehsil_hi: "",
    district_hi: "",
    state_hi: "",
    country_hi: "भारत",
    spot_hi: "",
    same_as: 0,
  },
  {
    n: 3,
    title: "SEBI mulls easing disclosure",
    groups: ["stock-market", "money"],
    day_said: "on Monday",
    hi: {
      easy: ["mulls = सोच रही है", "disclosure norms = क्या बताना ज़रूरी है, इसके नियम", "FPIs = विदेशी निवेशक", "beneficial owner = जिसका असल में पैसा है", "offloaded equities = शेयर बेचे", "round-tripping = अपना ही पैसा विदेशी नाम से लगाना"],
      points: [
        { text: "**SEBI** (शेयर बाज़ार की निगरानी करने वाली संस्था) सोच रही है कि बड़े **विदेशी निवेशकों** से कम सवाल पूछे जाएं।", label: "क्या हुआ" },
        { text: "अभी 40,000 करोड़ रुपये से ज़्यादा के शेयर रखने वालों को बताना पड़ता है कि पैसा किसका है; यह सीमा **90,000 करोड़** हो सकती है।", label: "अभी नियम क्या है" },
        { text: "विदेशी अपना पैसा निकाल रहे हैं: फरवरी में उन्होंने **31,500 करोड़ रुपये** के शेयर बेचे, जो दो साल में सबसे ज़्यादा है।", label: "SEBI ऐसा क्यों चाहती है" },
        { text: "डर यह है कि भारत के लोग अपना ही पैसा विदेशी नाम से छिपाकर लगाएंगे; **20 मार्च** तक कोई भी राय दे सकता है।", label: "इससे क्या गड़बड़ हो सकती है" },
      ],
      h: "विदेशी निवेशकों से कम सवाल पूछ सकती है SEBI",
      what: "बड़े विदेशी निवेशकों के लिए नियम आसान हो सकते हैं",
      who: "SEBI, शेयर बाज़ार की निगरानी करने वाली संस्था",
      whom: "बहुत ज़्यादा भारतीय शेयर रखने वाले विदेशी निवेशक",
      whose: "विदेशी निवेशकों के लिए SEBI के नियम",
      when: "सोमवार, 2 मार्च",
      why: "विदेशी भारत से अपना पैसा निकाल रहे हैं",
      which: "",
      where: "भारत",
      how: "सिर्फ 90,000 करोड़ से ऊपर वालों को बताना होगा",
      how_many: "",
      how_much: "फरवरी में 31,500 करोड़ रुपये के शेयर बिके",
      how_long: "20 मार्च तक राय दे सकते हैं",
      how_often: "",
      how_far: "",
      how_old: "",
    },
    en: {
      easy: ["mulls = is thinking about", "disclosure norms = rules on what investors must tell", "FPIs = foreign investors", "beneficial owner = the person whose money it really is", "offloaded equities = sold shares", "round-tripping = hiding your own money behind a foreign name"],
      points: [
        { text: "**SEBI** (the share market's watchdog) may ask big **foreign investors** fewer questions about whose money they bring to India.", label: "What happened" },
        { text: "Today those with more than ₹40,000 crore in Indian shares must say whose money it is; soon it may be **₹90,000 crore**.", label: "What the rule says now" },
        { text: "Foreigners are taking their money out: in February they sold shares worth **₹31,500 crore**, the most in two years.", label: "Why SEBI wants this" },
        { text: "Some fear that Indians could then hide their own money behind a foreign name; anyone can write to SEBI until **20 March**.", label: "What could go wrong" },
      ],
      h: "SEBI may ask foreign investors fewer questions",
      what: "SEBI wants easier rules for big foreign investors",
      who: "SEBI, the share market's watchdog",
      whom: "Foreign investors who own very many Indian shares",
      whose: "SEBI's rules for foreign investors",
      when: "Monday, 2 March",
      why: "Foreigners are taking their money out of India",
      which: "",
      where: "India",
      how: "Only those above ₹90,000 crore would have to tell",
      how_many: "",
      how_much: "₹31,500 crore of shares sold in February",
      how_long: "People can write to SEBI until 20 March",
      how_often: "",
      how_far: "",
      how_old: "",
    },
    importance: 6,
    scope: "country",
    country: "India",
    state: "",
    district: "",
    tehsil: "",
    place: "",
    spot: "",
    place_hi: "",
    tehsil_hi: "",
    district_hi: "",
    state_hi: "",
    country_hi: "भारत",
    spot_hi: "",
    same_as: 0,
  },
  {
    n: 4,
    title: "रतनवन भूमि अधिग्रहण अध्यादेश",
    groups: ["politics", "farming"],
    day_said: "मंगलवार को",
    hi: {
      easy: ["अध्यादेश = बिना वोटिंग बना कानून", "अंतरिम रोक = फिलहाल रोक दिया", "प्रथम दृष्टया उचित = पहली नज़र में सही", "भूस्वामी = ज़मीन का मालिक", "औद्योगिक गलियारा = फैक्ट्रियों का इलाका", "महाधिवक्ता = सरकार का वकील"],
      points: [
        { text: "**सुप्रीम कोर्ट** ने **रतनवन** का वह नया कानून फिलहाल रोक दिया है, जिससे सरकार किसानों की ज़मीन बिना पूछे ले सकती थी।", label: "क्या हुआ" },
        { text: "सरकार फैक्ट्रियों के लिए **18 गांवों** की ज़मीन लेना चाहती है, और इसका असर करीब 9,000 परिवारों पर पड़ेगा।", label: "किसकी ज़मीन जा सकती है" },
        { text: "सरकार के वकील ने कोर्ट से कहा कि फैक्ट्रियां बनने से **25,000 लोगों** को काम मिलेगा।", label: "सरकार क्या कहती है" },
        { text: "सरकार को चार हफ्ते में जवाब देना है, और कोर्ट **7 अप्रैल** को यह मामला फिर सुनेगा।", label: "अब कोर्ट कब सुनेगा" },
      ],
      h: "किसानों की ज़मीन लेने वाला कानून सुप्रीम कोर्ट ने रोका",
      what: "किसानों की ज़मीन लेने का कानून फिलहाल रुक गया",
      who: "सुप्रीम कोर्ट",
      whom: "18 गांवों के करीब 9,000 परिवार",
      whose: "18 गांवों के किसानों की ज़मीन",
      when: "मंगलवार, 3 मार्च",
      why: "जजों को किसानों की बात पहली नज़र में सही लगी",
      which: "रतनवन का ज़मीन वाला अध्यादेश (बिना वोटिंग बना कानून)",
      where: "रतनवन",
      how: "किसानों का एक संगठन इसके खिलाफ कोर्ट गया",
      how_many: "18 गांव, करीब 9,000 परिवार",
      how_much: "",
      how_long: "सरकार को 4 हफ्ते में जवाब देना है",
      how_often: "",
      how_far: "",
      how_old: "",
    },
    en: {
      easy: ["अध्यादेश = a law made without a vote", "अंतरिम रोक = stopped for now", "प्रथम दृष्टया उचित = seems right at first look", "भूस्वामी = the owner of the land", "औद्योगिक गलियारा = an area for factories", "महाधिवक्ता = the state's lawyer"],
      points: [
        { text: "The **Supreme Court** has stopped, for now, a new law that lets **Ratanvan** take farmers' land without asking them.", label: "What happened" },
        { text: "The state wants the land of **18 villages** for factories, and about 9,000 families would be affected.", label: "Whose land it is about" },
        { text: "The state's lawyer told the court that the factories will give work to **25,000 people**.", label: "What the state says" },
        { text: "The state has four weeks to answer, and the court will hear the case again on **7 April**.", label: "When the case goes on" },
      ],
      h: "Supreme Court stops law to take farmers' land",
      what: "A law to take farmers' land is stopped for now",
      who: "The Supreme Court",
      whom: "About 9,000 families in 18 villages",
      whose: "The land of farmers in 18 villages",
      when: "Tuesday, 3 March",
      why: "The judges think the farmers may be right",
      which: "Ratanvan's land ordinance (a law made without a vote)",
      where: "Ratanvan",
      how: "A farmers' group went to court against it",
      how_many: "18 villages, about 9,000 families",
      how_much: "",
      how_long: "The state has 4 weeks to answer",
      how_often: "",
      how_far: "",
      how_old: "",
    },
    importance: 7,
    scope: "state",
    country: "India",
    state: "Ratanvan",
    district: "",
    tehsil: "",
    place: "",
    spot: "",
    place_hi: "",
    tehsil_hi: "",
    district_hi: "",
    state_hi: "रतनवन",
    country_hi: "भारत",
    spot_hi: "",
    same_as: 0,
  },
];

// Nothing but the headline could be read (some feeds give it once more as the summary)
const onlyHeadline = (s) => String(s.text || "").split(s.title || "\n").join("").replace(/[\s.।|:–—-]+/g, "").length < 20;

function storyBlock(s, i) {
  const where = [s.tehsilHint, s.districtHint, s.stateHint].filter(Boolean).join(", ");
  return [
    `### Story ${i + 1}`,
    `Source: ${s.sourceName}${where ? ` (from its ${where} news page)` : ""}`,
    `Published: ${s.publishedIST}`,
    ...(s.always ? ["Always write: yes"] : []),
    `Title: ${s.title}`,
    `Text: ${onlyHeadline(s) ? "(only the headline is known)" : s.text}`,
  ].join("\n");
}
// (Cloudflare's AI counts every word of the request against its free daily allowance: it gets two examples)
const examples = (list) => `An example with ${list.length} invented stories. It shows the style; its facts, and its labels, belong to no other story.
${list.map((k, i) => storyBlock(EXAMPLE_STORIES[k], i)).join("\n\n")}
Answer:
${JSON.stringify({ stories: list.map((k, i) => ({ ...EXAMPLE_ANSWERS[k], n: i + 1, left: list.length - 1 - i })) })}`;
const EXAMPLE = examples([0, 1, 2, 3]);
const SHORT_EXAMPLE = examples([1, 2]);

// The days around the stories, so "on Tuesday" gets its right date: from 8 days before the newest story to 7 days after
// it ("will decide on Friday")
const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
function calendar(stories) {
  const newest = Math.max(...stories.map((s) => s.published || 0));
  if (!(newest > 0)) return "";
  const days = Array.from({ length: 16 }, (_, i) => DAY.format(newest + (i - 8) * 86400e3).replace(",", ""));
  return `Calendar: ${days.join(", ")}\n\n`;
}
// (the last line: without it Gemini sometimes left stories out that seemed to fit no group)
const storiesText = (stories) => `${calendar(stories)}${stories.map(storyBlock).join("\n\n")}

${stories.length > 1 ? `Now write all ${stories.length} entries ("n" from 1 to ${stories.length}, "left" from ${stories.length - 1} down to 0) and leave none out` : 'Now write its entry ("n": 1, "left": 0)'}: a story that fits none of the groups gets an entry with ["${OTHER}"], too.`;

// Different Gemini models accept different settings, and Google answers only "invalid argument" (400)
// when one is not accepted. So each model starts with the full request and, after a 400, moves on to a
// simpler one: 0 = answer format + how much it thinks first, 1 = answer format only, 2 = plain JSON
// (the answer's shape is then only spelled out in the instructions).
export const VARIANTS = 3;
const JSON_SHAPE = `Reply with JSON only, with the same fields as the answer of the example (one entry per story, nothing left out).
"groups" may only use: ${CHOICES.join(", ")}. "scope" is one of: ${SCOPES.join(", ")}.`;
// How much Gemini thinks before it answers: sorting headlines needs none; writing gets better with it (it costs time,
// but nothing of the free limit, which counts requests)
const THINK = { sort: "minimal", write: process.env.GEMINI_THINK || site.gemini.think || "medium" };

const generation = (variant, schema, maxOutputTokens, temperature, thinkingLevel) => ({
  temperature,
  maxOutputTokens,
  responseMimeType: "application/json",
  ...(variant <= 1 ? { responseSchema: schema } : {}),
  ...(variant === 0 ? { thinkingConfig: { thinkingLevel } } : {}),
});

export function requestBody(stories, variant = 0) {
  return {
    systemInstruction: { parts: [{ text: [SYSTEM, ...(variant >= 2 ? [JSON_SHAPE] : []), EXAMPLE].join("\n\n") }] },
    contents: [{ role: "user", parts: [{ text: storiesText(stories) }] }],
    generationConfig: generation(variant, SCHEMA, 60000, 0.2, THINK.write),
  };
}

// ---------- sorting: which group a headline belongs to (before anything is written) ----------
const SORT_SYSTEM = `You sort Indian news (Hindi or English) into the groups of "The Simplest News". The website shows ONLY news in these groups:
${GROUP_LIST.map((g) => `- ${g.slug}: ${g.en} (${g.about_en})`).join("\n")}

For every numbered item give "g": 1 to 3 group slugs from the list, best first. ${POLITICS}.
If the item fits none of the groups (for example ${NOT_OURS}), give ["${OTHER}"]. When in doubt, give ["${OTHER}"].
These are "other" too, even when a leader or an officer is in them: a visit to a festival, fair, temple, wedding or function; police patrols, raids and arrests (unless for fraud); fires, floods and accidents; a meeting, inspection or review that decides nothing new for people; wishes, tributes and birthdays.
An item that begins with "Trending Google search" is words that people type into Google, with the headlines that Google shows for them. Sort it only when the words name a subject of the news (a person, party, company, scheme, place or event) and the headlines tell news about exactly this subject. A language ("Tamil"), a newspaper or channel, a website or its login, "news" or "today" is "other", whatever the headlines say.
Reply with JSON {"items":[{"n":1,"g":["politics"]}]} with exactly one entry for every item, using its number "n".`;

const SORT_SCHEMA = {
  type: "OBJECT",
  properties: { items: { type: "ARRAY", items: { type: "OBJECT", properties: { n: { type: "INTEGER" }, g: { type: "ARRAY", items: { type: "STRING", enum: CHOICES } } }, required: ["n", "g"] } } },
  required: ["items"],
};

// items: [{ text }] — a headline with a few words of the story, or a trending topic with its news headlines
export function sortBody(items, variant = 0) {
  return {
    systemInstruction: { parts: [{ text: variant >= 2 ? `${SORT_SYSTEM}\n"g" may only use: ${CHOICES.join(", ")}. Reply with JSON only.` : SORT_SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: items.map((it, i) => `${i + 1}. ${String(it.text).replace(/\s+/g, " ").trim()}`).join("\n") }] }],
    generationConfig: generation(variant, SORT_SCHEMA, 16000, 0, THINK.sort),
  };
}

// Three slips that Cloudflare's AI makes now and then (in 4 of 21 answers on 26 December 2026): {"text","A sentence"} instead
// of {"text":"A sentence"}; no "},{" between two points (the later one would then silently take the place of the first); and
// the list "easy" (needed only while it writes) in { } instead of [ ]
const QUOTED = '"(?:[^"\\\\]|\\\\.)*"';
const NEXT_POINT = new RegExp(`("text"\\s*:\\s*${QUOTED}\\s*,\\s*"label"\\s*:\\s*${QUOTED})\\s*,\\s*(?="text"\\s*:)`, "g");
const fixSlips = (s) =>
  s
    .replace(/"easy"\s*:\s*\{[^{}]*\}/g, '"easy":[]')
    .replace(/([{,]\s*"(?:text|label)")\s*,(?=\s*")/g, "$1:")
    .replace(NEXT_POINT, "$1},{");
// The answer as JSON, even when Gemini wraps it in ``` fences or adds a sentence around it. A list cut off in the middle
// (the answer reached its longest length) gives the entries that are complete.
export function parseAnswer(raw) {
  const s = fixSlips(String(raw || "").replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""));
  try {
    return JSON.parse(s);
  } catch {}
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  try {
    if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
  } catch {}
  const m = /"(stories|items|groups|texts)"\s*:\s*\[/.exec(s);
  const list = m ? complete(s.slice(m.index + m[0].length)) : [];
  if (list.length) return { [m[1]]: list };
  throw new Error("answer is not JSON");
}
// The complete { … } objects at the start of a list's text
function complete(text) {
  const out = [];
  let depth = 0;
  let from = -1;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") {
      if (depth++ === 0) from = i;
    } else if (c === "}" && depth > 0 && --depth === 0) {
      try {
        out.push(JSON.parse(text.slice(from, i + 1)));
      } catch {}
    } else if (c === "]" && depth === 0) break;
  }
  return out;
}

const variantOf = new Map(); // "stories:<model>" (writing), "items:<model>" (sorting), "groups:<model>" (same news?) or "texts:<model>" (the second reading) -> request shape that works
const broken = new Map(); // models that are not asked any more in this run -> why (they refused every request shape, or they hang)

// The request shape each model accepts, kept between runs (the database stores it), so no run wastes a request
// on a shape that model refuses
export const requestShapes = {
  get: () => Object.fromEntries(variantOf),
  set: (shapes = {}) => {
    // (names without the job are from before Gemini could think first: its shapes are tried again)
    for (const [job, v] of Object.entries(shapes)) if (/^(stories|items|groups|texts):/.test(job) && Number.isInteger(v) && v >= 0 && v < VARIANTS) variantOf.set(job, v);
  },
};

// One request to one model. makeBody(variant) builds it; `key` is the list the answer must have ("stories", "items", "groups" or "texts").
// The run must end in time (GitHub stops it after 24 minutes, and then all its work is lost): no request after this moment
let deadline = Infinity;
export const setDeadline = (at) => (deadline = at);

// The short questions of the second model, "is it the same news?" and the second reading, take 3 to 15 seconds, or it hangs
const SHORT = new Set(["groups", "texts"]);
async function callModel(model, makeBody, key) {
  const job = `${key}:${model}`;
  for (;;) {
    const left = deadline - Date.now();
    if (left < 10000) throw Object.assign(new Error("no time left in this run"), { late: true });
    const variant = variantOf.get(job) || 0;
    tries.set(model, triesOf(model) + 1);
    const res = await fetch(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": KEY },
      body: JSON.stringify(makeBody(variant)),
      signal: AbortSignal.timeout(Math.min(SHORT.has(key) ? 60000 : 150000, left)),
    });
    const text = await res.text();
    if (res.status === 429) {
      // Google says which limit it was: per minute (wait a little) or per day (the free limit for today is used up)
      const q = quotaOf(text);
      if (/PerMinute/i.test(q.id) && !/PerDay/i.test(q.id)) {
        const err = new Error(`${model}: too many requests this minute (${q.id})`);
        err.status = 429;
        throw err;
      }
      dailyLimits.set(model, { value: Number(q.value) || 0 });
      // (the main model's words are kept: the stand-in models have their own, smaller limits)
      if (model === PRIMARY || !lastLimit.startsWith(`${PRIMARY}:`)) lastLimit = `${model}: ${q.id || "no quota id"}${q.value ? ` = ${q.value}` : ""} · ${firstLine(text).slice(0, 120)}`;
      throw new QuotaError(`${model}: free limit reached (429)${q.id ? ` ${q.id}${q.value ? ` = ${q.value}` : ""}` : ` ${firstLine(text)}`}`);
    }
    if (res.status === 400 && variant < VARIANTS - 1) {
      log(`[gemini] ${model} did not accept request shape ${variant} (${firstLine(text)}); trying a simpler one`);
      variantOf.set(job, variant + 1);
      continue;
    }
    if (res.status === 400 || res.status === 404) broken.set(model, `HTTP ${res.status}`);
    if (!res.ok) {
      const err = new Error(`${model}: HTTP ${res.status} ${firstLine(text)}`);
      err.status = res.status;
      throw err;
    }
    const json = JSON.parse(text);
    const first = json.candidates?.[0];
    const raw = (first?.content?.parts || []).map((p) => (p.thought ? "" : p.text || "")).join("").replace(/^\s*<thought>[\s\S]*?<\/thought>/, "");
    // Google refuses to write about something in this request: the same request would be refused again
    const refused = json.promptFeedback?.blockReason || (/SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/.test(first?.finishReason || "") && first.finishReason);
    if (!raw.trim() && refused) throw Object.assign(new Error(`${model}: Google refused this request (${refused})`), { unreadable: true, refused: true });
    let out;
    try {
      out = parseAnswer(raw);
      if (!Array.isArray(out[key]) || (key === "stories" && !out[key].length)) throw new Error(`answer has no ${key}`);
    } catch (e) {
      throw Object.assign(new Error(`${model}: ${raw.trim() ? e.message : "empty answer"}`), { unreadable: true });
    }
    return { list: out[key], variant, usage: tokens(json.usageMetadata) };
  }
}

// Which limit a 429 answer is about, e.g. { id: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", value: "500" }
export function quotaOf(text) {
  try {
    for (const d of JSON.parse(text).error?.details || []) {
      const v = d.violations?.find((x) => x.quotaId);
      if (v) return { id: String(v.quotaId), value: v.quotaValue ? String(v.quotaValue) : "" };
    }
  } catch {}
  return { id: "", value: "" };
}

// How many tokens a request used (Google bills by these): what we sent, the answer, and Gemini's own thinking
export const tokens = (u = {}) => ({ in: u.promptTokenCount || 0, out: u.candidatesTokenCount || 0, think: u.thoughtsTokenCount || 0 });

const firstLine = (text) => {
  try {
    return JSON.parse(text).error?.message?.slice(0, 160) || text.slice(0, 160);
  } catch {
    return String(text).replace(/\s+/g, " ").slice(0, 160);
  }
};

const outOfQuota = new Set();
const hanging = new Map(); // model -> how many questions "is it the same news?" in a row it has not answered in time
// Every request sent to each model in this run, answered or not: Google counts failed tries ("busy") against the
// free daily limit too, so the day is planned by tries, not only by answers
const tries = new Map();
export const triesOf = (model) => tries.get(model) || 0;
// Google's own words the last time it refused for a limit (kept in the run's note)
export let lastLimit = "";

// Asks the models in order. Returns { model, variant, list, usage } (usage = the tokens this request used).
// Throws QuotaError when every model's free limit is used up, or the last error when no model could answer.
async function ask(makeBody, key, models = MODELS) {
  let lastErr;
  for (const model of models) {
    if (outOfQuota.has(model) || broken.has(model)) continue;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const answer = await callModel(model, makeBody, key);
        hanging.delete(model);
        return { model, ...answer };
      } catch (err) {
        lastErr = err;
        if (err instanceof QuotaError) {
          outOfQuota.add(model);
          log(`[gemini] ${err.message.slice(0, 160)}`);
          break;
        }
        log(`[gemini] ${String(err.message).slice(0, 200)}`);
        // another model or another try would not help (the question "is it the same news?" is asked again in two halves, and
        // a story without a second reading stays as it is)
        if (err.late || err.refused || (err.unreadable && (attempt === 2 || SHORT.has(key)))) throw err;
        // (it hangs: not asked in this run any more, because every question would wait 2 minutes for it)
        if (SHORT.has(key) && err.name === "TimeoutError") {
          hanging.set(model, (hanging.get(model) || 0) + 1);
          if (hanging.get(model) >= 3) broken.set(model, "timeout");
        }
        if (broken.has(model) || key === "texts") break;
        // "high demand" (503): no second try now (every try counts against the free daily limit); the next model.
        // Too many requests this minute (429), a timeout or a broken answer: wait a little and try once more.
        if (err.status === 503) break;
        if (attempt === 1) await sleep(err.status === 429 ? 30000 : 4000);
      }
    }
  }
  if (models.every((m) => outOfQuota.has(m) || broken.has(m)) && models.some((m) => outOfQuota.has(m))) {
    throw new QuotaError("every model reached its free limit");
  }
  // e.g. the main model busy (503) and a stand-in model at its own small limit: Gemini is busy, not out of its limit
  if (lastErr instanceof QuotaError) throw new Error(`Gemini is busy (${lastErr.message.slice(0, 120)})`);
  // (late: another try in this run would not help)
  const why = models.filter((m) => broken.has(m)).map((m) => `${m}: ${broken.get(m)}`).join(", ");
  throw Object.assign(lastErr || new Error(`no model available${why && ` (${why})`}`), models.every((m) => broken.has(m)) ? { late: true } : {});
}

const byNumber = (list, i) => list.find((a) => Number(a?.n) === i + 1);
// The entry of a story: the one with its number, unless that one repeats the title of another story of the request
const letters = (text) => String(text || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
function entryOf(list, i, stories) {
  const isAbout = (a, s) => letters(a?.title).length > 5 && letters(s.title).startsWith(letters(a.title));
  const a = byNumber(list, i);
  if (!a || isAbout(a, stories[i]) || !stories.some((s) => isAbout(a, s))) return a;
  return list.find((x) => isAbout(x, stories[i]));
}

// Writes a batch: { model, variant, usage, results, unwritten } — results in the same order as `stories`, null where
// Gemini skipped one. A result's groups are only the site's groups ([] = "other": not news for this site).
// unwritten: how many stories at the end got no entry, because the answer stopped too early (they are asked again at once)
export async function summarize(stories) {
  const r = await ask((v) => requestBody(stories, v), "stories");
  const last = Math.max(...r.list.map((a) => Number(a?.n) || 0));
  return {
    model: r.model,
    variant: r.variant,
    usage: r.usage,
    results: stories.map((s, i) => clean(entryOf(r.list, i, stories), s)),
    unwritten: last >= 1 ? Math.max(0, stories.length - last) : 0,
  };
}

// The same writing as one plain text, for another AI (Cloudflare's, when Gemini is busy), and reading its answer:
// results in the same order as `stories`, null where it skipped one or wrote it badly
export const writePrompt = (stories) => `${SYSTEM}\n\n${JSON_SHAPE}\n\n${SHORT_EXAMPLE}\n\nNow the real stories. ${storiesText(stories)}`;
export function readWrite(text, stories) {
  let list = [];
  try {
    list = parseAnswer(text)?.stories || [];
  } catch {}
  return stories.map((s, i) => clean(Array.isArray(list) ? entryOf(list, i, stories) : null, s));
}

// Sorts items ({ text }) into the site's groups: { model, usage, groups } — for each item its groups,
// [] = "other" (none of the site's groups), or null where Gemini skipped it (it is sorted again next time).
// The same sorting as one plain text, for another AI (Cloudflare's, when Gemini is busy), and reading its answer
export const sortPrompt = (items) =>
  `${SORT_SYSTEM}\n"g" may only use: ${CHOICES.join(", ")}. Reply with JSON only.\n\nItems:\n${items.map((it, i) => `${i + 1}. ${String(it.text).replace(/\s+/g, " ").trim()}`).join("\n")}`;
export function readSort(text, n) {
  let list = [];
  try {
    list = parseAnswer(text)?.items || [];
  } catch {}
  return Array.from({ length: n }, (_, i) => {
    const a = Array.isArray(list) ? byNumber(list, i) : null;
    if (!a || !Array.isArray(a.g)) return null;
    return [...new Set(a.g.filter((g) => GROUPS.includes(g)))].slice(0, 3);
  });
}

export async function sortHeadlines(items) {
  const r = await ask((v) => sortBody(items, v), "items");
  const groups = items.map((_, i) => {
    const a = byNumber(r.list, i);
    if (!a || !Array.isArray(a.g)) return null;
    return [...new Set(a.g.filter((g) => GROUPS.includes(g)))].slice(0, 3);
  });
  return { model: r.model, usage: r.usage, groups };
}

// Which reports of a group tell the same news? groups: [[story, …], …]. Returns { model, usage, answers, list }: for each
// group the piece of news (a number) that each report tells, or null where Gemini gave no answer
const REPORT_ORDER = ["n", "news", "kind", "as"];
const GROUPS_SCHEMA = {
  type: "OBJECT",
  properties: {
    groups: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          g: { type: "INTEGER" },
          reports: { type: "ARRAY", items: { type: "OBJECT", properties: { n: { type: "INTEGER" }, news: { type: "STRING" }, kind: { type: "STRING", enum: KINDS }, as: { type: "INTEGER" } }, required: REPORT_ORDER, propertyOrdering: REPORT_ORDER } },
        },
        required: ["g", "reports"],
        propertyOrdering: ["g", "reports"],
      },
    },
  },
  required: ["groups"],
};
export function groupsBody(groups, variant = 0) {
  return {
    contents: [{ role: "user", parts: [{ text: `${RULES}\nReply with JSON only. An example (it is not a part of the question):\n\n${EXAMPLE_GROUP}\n\nIts answer: ${REPLY}\n\nNow the groups of the question:\n\n${groupsText(groups)}` }] }],
    generationConfig: {
      maxOutputTokens: 65000, // (no "temperature": below 1, Gemini 3 may repeat itself, says Google's guide)
      ...(variant <= 1 ? { responseMimeType: "application/json" } : {}),
      ...(variant === 0 ? { responseSchema: GROUPS_SCHEMA } : {}),
      thinkingConfig: { thinkingLevel: "low" }, // (with "high" it finds a small difference between any two reports: join.mjs)
    },
  };
}
export async function sortReports(groups, models = JUDGES) {
  const r = await ask((v) => groupsBody(groups, v), "groups", models);
  const answers = readGroups(r.list, groups);
  if (!answers.some(Boolean)) throw Object.assign(new Error(`${r.model}: no answer about any of the groups`), { unreadable: true });
  return { model: r.model, usage: r.usage, answers };
}

// The second reading of stories that were just written: [{ title, text, published, hi, en }]. Returns { model, usage, results }:
// for each story { fits, mistakes }, or null (no answer about it)
const PROOF_THINK = process.env.GEMINI_PROOF_THINK || "high";
export const proofBody = (stories, variant = 0) => ({
  contents: [{ role: "user", parts: [{ text: proofText(stories) }] }],
  generationConfig: {
    maxOutputTokens: 65000,
    ...(variant <= 1 ? { responseMimeType: "application/json" } : {}),
    ...(variant === 0 ? { responseSchema: PROOF_SCHEMA } : {}),
    thinkingConfig: { thinkingLevel: PROOF_THINK },
  },
});
export async function proofread(stories, models = JUDGES) {
  const r = await ask((v) => proofBody(stories, v), "texts", models);
  return { model: r.model, usage: r.usage, results: readProof(r.list, stories) };
}

const tidy = (s, max) => {
  s = String(s ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).replace(/\s+\S*$/, "") + "…" : s;
};

const name = (s, max) => (isNotSaid(s) ? "" : tidy(s, max));

// Text with **…** around its key words: only whole pairs stay, and no other marks
function marked(s) {
  const parts = String(s).split("**");
  if (parts.length % 2 === 0) parts.splice(-2, 2, parts.slice(-2).join(" ")); // one mark has lost its partner
  return parts
    .map((x, i) => (i % 2 && x.trim() ? x.replace(/^(\s*)([\s\S]*?)(\s*)$/, "$1**$2**$3") : x)) // (spaces inside a mark move outside)
    .join("")
    .replace(/(?<!\*)\*(?!\*)/g, (m, i, x) => (/\d/.test(x[i - 1] || "") && /\d/.test(x[i + 1] || "") ? m : "")) // ("30*40 feet" stays)
    .replace(/\s+/g, " ")
    .replace(/ ([,;:!?।]|\.(?!\d))/g, "$1")
    .trim();
}
const DEVA = /[ऀ-ॿ]/;
const latin = (s, max) => (DEVA.test(words(s)) ? "" : name(s, max));
// "₹5 crore" inside a Hindi text -> "₹5 करोड़", "25 December" -> "25 दिसंबर"
const UNITS_HI = { crore: "करोड़", crores: "करोड़", cr: "करोड़", lakh: "लाख", lakhs: "लाख", billion: "अरब", million: "मिलियन", trillion: "ट्रिलियन", percent: "प्रतिशत", km: "किमी", kg: "किलो" };
const hindiUnits = (s, lang) => (lang === "hi" ? hindiDates(s).replace(/(\d)\s*(crores?|cr|lakhs?|billion|million|trillion|percent|km|kg)\b\.?/gi, (_, d, u) => `${d} ${UNITS_HI[u.toLowerCase()]}`) : s);
const inLang = (s, lang) => (lang === "hi" ? DEVA.test(s) : !DEVA.test(s));
// Names and short forms may stand in English letters in Hindi ("OpenAI", "UPI", "GST 2.0"), a phrase may not
const wrongLang = (s, lang) => (lang === "hi" ? !DEVA.test(s) && (s.match(/\b[a-z]{2,}\b/g) || []).length >= 2 : DEVA.test(s));
const MOST_POINTS = 4;
// The points of a story: [["What happened", "39 village heads …"], …]. One without a sentence, in the wrong language, or
// saying the same as an earlier one is left out. Readers don't see the labels: a sentence without one stays.
const SPARE = { en: ["Also", "Good to know", "And"], hi: ["यह भी", "खास बात", "और"] }; // instead of a label used before
const FIRST = { en: "What happened", hi: "क्या हुआ" };
const NOTE = { en: "Good to know", hi: "खास बात" };
// How many points a story can have: when only its headline or a sentence or two could be read, more would be invented
// ("Tech teams are checking …" after a headline that says no more than that some websites are down)
const mostPoints = (story) => {
  if (typeof story.text === "string" && onlyHeadline(story)) return 1;
  const known = typeof story.text === "string" ? Math.max(story.text.length, String(story.title || "").length) : Infinity;
  return known < 160 ? 2 : known < 350 ? 3 : MOST_POINTS;
};
const words = (v) => (typeof v === "string" || typeof v === "number" ? String(v) : ""); // (an object is no text)
// a label in the wrong language ("Apply until when" over a Hindi sentence); a short form ("UPI") may stay
const wrongLabel = (s, lang) => (lang === "hi" ? !DEVA.test(s) && /[a-z]{3,}/.test(s) : DEVA.test(s));
function pointsOf(list, lang, most = MOST_POINTS) {
  const out = [];
  for (const p of Array.isArray(list) ? list : []) {
    // ("1. What happened" -> "What happened", but "5G in villages" stays)
    let label = tidy(words(p?.label).replace(/\*/g, "").replace(/^[\s•–—-]*(?:\d{1,2}[.)](?!\d)\s*)?/, "").replace(/[\s:.।]+$/, ""), 45);
    let text = hindiUnits(marked(tidy(words(p?.text).replace(/^[\s•–—-]+/, ""), 330)), lang);
    // "**What happened:** 39 …": the label again in front of the sentence
    const again = /^(?:\*\*)?([^:*]{2,45}):(?:\*\*)?\s+/.exec(text);
    if (again && again[1].trim().toLowerCase() === label.toLowerCase()) text = marked(text.slice(again[0].length));
    if (!label || wrongLabel(label, lang)) label = (out.length ? NOTE : FIRST)[lang]; // its sentence is fine
    if (isNotSaid(label) || isNotSaid(text) || text.length < 12 || !inLang(text, lang)) continue;
    label = plainWords(label, lang);
    text = plainWords(text, lang);
    if (out.some(([, t]) => t === text)) continue;
    const used = (x) => out.some(([l]) => l.toLowerCase() === x.toLowerCase());
    if (used(label)) label = SPARE[lang].find((x) => !used(x)); // the same label twice: its sentence is still news
    out.push([label, text]);
    if (out.length === most) break;
  }
  return out;
}

const STAMP = /\b(?:published|updated|posted|IST)\b|अपडेट|प्रकाशित/i;
const HOW_LONG = QUESTIONS.indexOf("how_long");
const HOW_OLD = QUESTIONS.indexOf("how_old");
// "a 100-year-old bridge" is an age and no length of time; "3 years in jail in a 10-year-old case" is both
const AGE = /\b(?:an? )?(?:[\d,.]+|[a-z]+)[- ]years?[- ]old\b|(?:[\d०-९,.]+\s*)?(?:साल|वर्ष|बरस)\s+(?:पुरान[^\s]*|की उम्र)/i;
const TIME = /[\d०-९]\s*-?\s*(?:minutes?|hours?|days?|weeks?|months?|years?|मिनट|घंट|दिन|हफ्त|सप्ताह|महीन|साल|वर्ष|बरस)/i;
const onlyAge = (s) => AGE.test(s) && !TIME.test(s.replace(AGE, " "));

// "How many?" counts people or things: "5 days" is a length of time, "216th meeting" no count
const HOW_MANY = QUESTIONS.indexOf("how_many");
const NUMBER = /(?:\d[\d,.]*|[०-९][०-९,.]*)/g;
const ORDINAL = /^(?:st|nd|rd|th)\b|^\s?(?:वां|वीं|वें|वाँ)/i;
const UNIT = /^\s*-?\s*(?:minutes?|hours?|days?|weeks?|months?|years?|मिनट|घंट|दिन|हफ्त|सप्ताह|महीन|साल|वर्ष|बरस)/i;
const noCount = (s) => {
  const found = [...s.matchAll(NUMBER)].map((m) => s.slice(m.index + m[0].length));
  return found.length > 0 && found.every((after) => ORDINAL.test(after) || UNIT.test(after));
};

function side(a, lang, most) {
  if (!a || typeof a !== "object") return null;
  // (quote marks go only when they stand around the whole headline)
  const h = plainWords(hindiUnits(tidy(words(a.h).replace(/\*\*/g, ""), 110).replace(/^["'“‘](.*)["'”’]$/, (m, x) => (/["'“”‘’]/.test(x) ? m : x)), lang), lang);
  if (h.length < 4 || isNotSaid(h)) return null;
  // (Gemini sometimes writes the English "Not mentioned" inside its Hindi answers)
  const q = QUESTIONS.map((k) => hindiUnits(tidy(words(a[k]).replace(/\*\*/g, ""), 220), lang)).map((v) => (isNotSaid(v) ? NOT_SAID[lang] : plainWords(v, lang)));
  // answers in the wrong language: one is left out, with three the story is not usable (it is written again later)
  const wrong = q.filter((v) => wrongLang(v, lang)).length;
  if (wrong > 2) return null;
  if (wrong) q.forEach((v, i) => wrongLang(v, lang) && (q[i] = NOT_SAID[lang]));
  // an age belongs under "How old?", not "How long?"
  if (onlyAge(q[HOW_LONG])) {
    if (isNotSaid(q[HOW_OLD])) q[HOW_OLD] = q[HOW_LONG];
    q[HOW_LONG] = NOT_SAID[lang];
  }
  if (noCount(q[HOW_MANY].replace(/\baged (\d+)/gi, "$1 years"))) q[HOW_MANY] = NOT_SAID[lang]; // ("Queen Camilla aged 79" is no count either)
  if (q[HOW_OLD] === q[HOW_LONG]) q[HOW_OLD] = NOT_SAID[lang]; // ("30 years" for both: a length of time)
  const p = pointsOf(a.points, lang, most);
  return { h, ...(p.length ? { p } : {}), q };
}

// One story of the answer, checked: { hi, en, groups, … }, null when it can't be used, or { other: true } when the AI
// says it is news for none of the site's groups (then nothing is written about it)
export function clean(a, story = {}) {
  if (!a) return null;
  const given = [a.groups].flat().filter((g) => typeof g === "string"); // (one group may come without its list)
  const most = mostPoints(story);
  const hi = side(a.hi, "hi", most);
  const en = side(a.en, "en", most);
  // the text does not tell the day (or only the website's stamp does): then "When?" is not answered
  if (typeof a.day_said === "string" && (isNotSaid(a.day_said) || STAMP.test(a.day_said))) {
    if (hi) hi.q[WHEN] = NOT_SAID.hi;
    if (en) en.q[WHEN] = NOT_SAID.en;
  }
  if (hi) hi.q[WHEN] = withDate(hi.q[WHEN], "hi", story.published, hi.q[0]);
  if (en) en.q[WHEN] = withDate(en.q[WHEN], "en", story.published, en.q[0]);
  // nothing but a headline, or nothing at all: not written
  const empty = (x) => !x || (!x.p && x.q.every(isNotSaid));
  const copied = EXAMPLE_NAMES.exec(JSON.stringify([hi, en]))?.[0];
  if (copied && !`${story.title} ${story.text}`.toLowerCase().includes(copied.toLowerCase())) return null; // (from the example, not from the story)
  if (!hi || !en || (empty(hi) && empty(en))) return given.length && given.every((g) => g === OTHER) ? { other: true } : null;
  const imp = Math.max(1, Math.min(10, Math.round(Number(a.importance) || 4)));
  return {
    hi,
    en,
    groups: [...new Set(given.filter((g) => GROUPS.includes(g)))].slice(0, 3),
    imp,
    scope: SCOPES.includes(a.scope) ? a.scope : "",
    // (a name that is "Not mentioned" is no name; a Hindi name must be in Hindi letters)
    // (and an English one in English letters)
    place: {
      country: latin(a.country, 60),
      state: latin(a.state, 60),
      district: latin(a.district, 60),
      tehsil: latin(a.tehsil, 60),
      local: latin(a.place, 80),
      spot: latin(a.spot, 100),
      local_hi: inHindi(tidy(a.place_hi, 80)),
      tehsil_hi: inHindi(tidy(a.tehsil_hi, 60)),
      district_hi: inHindi(tidy(a.district_hi, 60)),
      state_hi: inHindi(tidy(a.state_hi, 60)),
      country_hi: inHindi(tidy(a.country_hi, 60)),
      spot_hi: inHindi(tidy(a.spot_hi, 100)),
    },
  };
}
