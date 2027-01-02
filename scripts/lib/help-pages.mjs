// About, Editorial Policy, Contact, Privacy Policy, Terms and Disclaimer — in Hindi and English.
// Google AdSense asks for these pages. Change the text here if anything about the site changes.
const h = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// The AI that writes when Gemini is busy (config/site.json > rewrite.writer), as readers know it
export const backupWriter = (site) => (/gemma/i.test(site.rewrite?.writer || "") ? "Google Gemma" : "Mistral");

export function HELP_PAGES(site, { groups = [], base = "" } = {}) {
  const mail = `<a href="mailto:${site.email}">${site.email}</a>`;
  // the editor (config/site.json > editor); the Hindi pages show the name as it is written there
  const ed = site.editor || {};
  const name = h(ed.name);
  const titleEn = h(ed.title_en || "Editor");
  const titleHi = h(ed.title_hi || "संपादक");
  const policy = `${base}/editorial-policy/`;
  const topics = (lang) => groups.map((g) => h(lang === "hi" ? g.hi : g.en)).join(", ");
  const backup = backupWriter(site);
  const updated = "25 December 2026";
  // who made the maps, names and PIN codes with which a reader's place is found (src/assets/js/place.js)
  const link = (address, text) => `<a href="${address}" rel="noopener">${text}</a>`;
  const odbl = link("https://opendatacommons.org/licenses/odbl/", "ODbL");
  const godl = link("https://www.data.gov.in/Godl", "GODL-India");
  const ours = `<a href="${base}/assets/geo/map/LICENSE.txt">/assets/geo/map/</a>`;
  const credits = `<ul>
<li>${link("https://lgdirectory.gov.in/", "Local Government Directory")}, Government of India (${godl})</li>
<li>© ${link("https://www.openstreetmap.org/copyright", "OpenStreetMap contributors")} (${odbl})</li>
<li>${link("https://www.geonames.org/", "GeoNames")} (${link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")})</li>
<li>${link("https://www.indiapost.gov.in/", "India Post")}, Government of India (${godl})</li>
<li>${link("https://datameet.org/", "DataMeet")} (CC0)</li>
<li>dr5hn, ${link("https://github.com/dr5hn/countries-states-cities-database", "Countries States Cities Database")} (${odbl})</li>
</ul>`;
  // only when Google Analytics is switched on in config/site.json
  const gaHi = site.analytics?.ga4
    ? `<h2>विज़िटर गिनती (Google Analytics)</h2>
<p>यह जानने के लिए कि कितने लोग साइट पढ़ते हैं और कौन-सी खबरें खोलते हैं, हम Google Analytics इस्तेमाल करते हैं। यह कुकीज़ से आपके ब्राउज़र, डिवाइस, अनुमानित जगह (शहर/राज्य) और देखे गए पेजों की जानकारी Google को भेजता है। हम इससे किसी व्यक्ति को नहीं पहचानते। इसे बंद करने के लिए: <a href="https://tools.google.com/dlpage/gaoptout" rel="noopener">Google Analytics opt-out add-on</a>, या ब्राउज़र में कुकीज़ बंद करें। ज़्यादा जानकारी: <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">Google हमारे पार्टनर की साइटों के डेटा का इस्तेमाल कैसे करता है</a>।</p>
`
    : "";
  const gaEn = site.analytics?.ga4
    ? `<h2>Visitor statistics (Google Analytics)</h2>
<p>To know how many people read the site and which stories they open, we use Google Analytics. With cookies it sends Google information about your browser, device, approximate location (city/state) and the pages you view. We don't use it to identify anyone. To turn it off: the <a href="https://tools.google.com/dlpage/gaoptout" rel="noopener">Google Analytics opt-out add-on</a>, or block cookies in your browser. More: <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">How Google uses information from sites that use its services</a>.</p>
`
    : "";
  return [
    {
      slug: "about",
      title: "About · हमारे बारे में",
      hi: `<h1>हमारे बारे में</h1>
<p><b>The Simplest News</b> (${site.domain}) पर हर खबर सबसे छोटे और आसान शब्दों में मिलती है — हिंदी और अंग्रेज़ी दोनों में।</p>
<h2>यह कैसे काम करता है</h2>
<ul>
<li>हर 30 मिनट में हमारा रोबोट भारत की बड़ी समाचार वेबसाइटों की RSS फ़ीड पढ़ता है — देश, दुनिया, राज्य और ज़िलों की खबरें।</li>
<li>Google Gemini (AI) — और Gemini व्यस्त हो तो ${backup} (AI) — हर खबर का सबसे छोटा शीर्षक लिखता है, उसे एक छोटे पैराग्राफ़ में समझाता है और 15 सवालों के जवाब देता है: क्या, कौन, किसे, किसका, कब, क्यों, कौन-सा, कहां, कैसे, कितने, कितना, कितने समय तक, कितनी बार, कितनी दूर, कितना पुराना। जो बात मूल खबर में नहीं है, उसके आगे “जानकारी नहीं” लिखा होता है।</li>
<li>एक ही खबर कई अखबारों में हो, तो वह यहां एक ही बार दिखती है: ज़्यादातर सबसे नए अखबार के हिसाब से, और सभी अखबारों के लिंक के साथ। जो बात इस अखबार ने नहीं बताई, वह हम दूसरे अखबार से लेते हैं और उसका नाम साथ में लिखते हैं।</li>
<li>हम मूल खबर कॉपी नहीं करते। हर खबर के साथ मूल वेबसाइट का लिंक होता है, ताकि आप पूरी खबर वहीं पढ़ सकें।</li>
<li>जो वेबसाइट robots.txt से रोबोट को मना करती हैं, उनके पेज हम नहीं पढ़ते।</li>
<li>उत्तर प्रदेश, बिहार, मध्य प्रदेश, राजस्थान, दिल्ली, हरियाणा, झारखंड, उत्तराखंड, छत्तीसगढ़ और हिमाचल प्रदेश की ज़िला और तहसील स्तर की खबरें भी।</li>
</ul>
<h2>आपकी जगह</h2>
<p>अपने ज़िले और राज्य की खबरों के लिए ऊपर 📍 दबाएं। फिर GPS से अपनी जगह ढूंढें, या अपने शहर, तहसील, ज़िले का नाम या पिन कोड लिखें। आपका फ़ोन जगह का नाम खुद ढूंढता है, हमारी अपनी साइट की नक्शा फ़ाइलों से। आपकी सही जगह किसी को नहीं भेजी जाती और कहीं सेव नहीं होती (<a href="${base}/privacy/">प्राइवेसी पॉलिसी</a>)।</p>
<p>नक्शे, जगहों के नाम और पिन कोड हमने इनसे बनाए हैं (फ़ोन के लिए छोटा करके और जोड़कर)। इन सबका धन्यवाद:</p>
${credits}
<p>हमारी नक्शा फ़ाइलें (${ours}) कोई भी इसी लाइसेंस (ODbL) के साथ इस्तेमाल कर सकता है।</p>
<p>AI से गलती हो सकती है। ज़रूरी फ़ैसले से पहले मूल खबर ज़रूर पढ़ें। गलती दिखे तो ${mail} पर बताएं।</p>
<h2>कौन चलाता है</h2>
<p>${name ? `<b>${titleHi}:</b> ${name}। ` : ""}साइट पर छपने वाली हर खबर की ज़िम्मेदारी संपादक की है। खबरें कैसे चुनी और लिखी जाती हैं, यह हमारी <a href="${policy}">संपादकीय नीति</a> में है।</p>`,
      en: `<h1>About us</h1>
<p><b>The Simplest News</b> (${site.domain}) gives you every story in the shortest, simplest words — in Hindi and in English.</p>
<h2>How it works</h2>
<ul>
<li>Every 30 minutes our robot reads the RSS feeds of major Indian news websites — national, world, state and district news.</li>
<li>Google Gemini (AI) — or ${backup} (AI) when Gemini is busy — writes the shortest headline for each story, explains it in one short paragraph and answers 15 questions: what, who, whom, whose, when, why, which, where, how, how many, how much, how long, how often, how far and how old. When the original story does not say it, the answer is “Not mentioned”.</li>
<li>When several newspapers tell the same news, it is here only once: mostly as the newest newspaper tells it, with links to all of them. What this newspaper doesn't say, we take from another one and write that newspaper's name next to it.</li>
<li>We don't copy the original story. Every story links to the original website, where you can read it in full.</li>
<li>We don't read pages of websites that ask robots to stay away (robots.txt).</li>
<li>District and tehsil news for Uttar Pradesh, Bihar, Madhya Pradesh, Rajasthan, Delhi, Haryana, Jharkhand, Uttarakhand, Chhattisgarh and Himachal Pradesh.</li>
</ul>
<h2>Your place</h2>
<p>For the news of your district and state, tap 📍 at the top. Then find your place with GPS, or type the name of your town, tehsil or district, or your PIN code. Your phone finds the name of the place by itself, with map files from our own site. Your exact position is not sent to anybody and is not stored (<a href="${base}/privacy/">Privacy Policy</a>).</p>
<p>We made the maps, names of places and PIN codes from these sources (joined, and made smaller for phones). Thanks to all of them:</p>
${credits}
<p>Anybody may use our own map files (${ours}) under the same licence (ODbL).</p>
<p>AI can make mistakes. Please read the original story before any important decision. Found a mistake? Write to ${mail}.</p>
<h2>Who runs it</h2>
<p>${name ? `<b>${titleEn}:</b> ${name}. ` : ""}The editor is responsible for everything the site publishes. How stories are chosen and written: our <a href="${policy}">Editorial Policy</a>.</p>`,
    },
    {
      slug: "contact",
      title: "Contact · संपर्क",
      hi: `<h1>संपर्क करें</h1>
<p>ईमेल: ${mail}</p>
<h2>गलती, शिकायत या खबर हटाने का अनुरोध</h2>
<p>किसी खबर के सार में गलती हो, या आप किसी समाचार संस्था की ओर से अपनी खबर हटवाना चाहते हैं, तो खबर का लिंक भेजें। हम 24 घंटे में जवाब देने और 15 दिन में शिकायत सुलझाने की कोशिश करते हैं।</p>
<h2>शिकायत अधिकारी (Grievance Officer)</h2>
<p>${name ? `${name} (${titleHi})` : "The Simplest News टीम"} · ${mail}</p>`,
      en: `<h1>Contact us</h1>
<p>Email: ${mail}</p>
<h2>Mistakes, complaints and removal requests</h2>
<p>If a summary has a mistake, or you represent a news organisation and want a story removed, send us the link. We aim to reply within 24 hours and to resolve complaints within 15 days.</p>
<h2>Grievance Officer</h2>
<p>${name ? `${name} (${titleEn})` : "The Simplest News team"} · ${mail}</p>`,
    },
    {
      slug: "editorial-policy",
      title: "Editorial Policy · संपादकीय नीति",
      hi: `<h1>संपादकीय नीति</h1>
<p><i>आखिरी बदलाव: 2 जनवरी 2027</i></p>
<h2>हम कौन हैं</h2>
<p><b>The Simplest News</b> (${site.domain})${name ? ` · <b>${titleHi}:</b> ${name}` : ""}। साइट पर छपने वाली हर खबर की ज़िम्मेदारी संपादक की है। संपर्क: ${mail}</p>
<h2>हम क्या छापते हैं</h2>
<p>वो खबरें जो लोगों के पैसे, काम और अधिकारों से जुड़ी हैं${groups.length ? ` — इन ${groups.length} विषयों में: ${topics("hi")}` : ""}। बाकी खबरें (खेल, फ़िल्में, अपराध, हादसे, मौसम, धर्म…) हम नहीं छापते।</p>
<h2>खबरें कहां से आती हैं</h2>
<p>भारत और दुनिया के जाने-माने समाचार संस्थानों की सार्वजनिक RSS फ़ीड से — राष्ट्रीय और क्षेत्रीय अख़बार, टीवी चैनल और न्यूज़ वेबसाइटें, जैसे NDTV, The Hindu, ThePrint, India Today, BBC Hindi और आज तक। जो वेबसाइट robots.txt से रोबोट को मना करती हैं, उनके पेज हम नहीं पढ़ते।</p>
<h2>खबर कैसे लिखी जाती है</h2>
<ol>
<li>हर 30 मिनट में हमारा रोबोट नई हेडलाइन इकट्ठा करता है।</li>
<li>Google Gemini (AI) हर हेडलाइन को हमारे विषयों में बांटता है (Gemini व्यस्त हो तो Cloudflare के मुफ़्त AI); बाकी छोड़ दी जाती हैं।</li>
<li>Gemini (व्यस्त हो तो ${backup}) मूल खबर पढ़कर सबसे छोटा शीर्षक, एक छोटा पैराग्राफ़ और 15 सवालों के छोटे जवाब (क्या, कौन, किसे, किसका, कब, क्यों, कौन-सा, कहां, कैसे, कितने, कितना, कितने समय तक, कितनी बार, कितनी दूर, कितना पुराना) हिंदी और अंग्रेज़ी में लिखता है — सिर्फ़ मूल खबर की बातों से। जो बात मूल खबर में नहीं है, वहां “जानकारी नहीं” लिखा होता है।</li>
<li>Google का एक और AI ज़्यादातर नए सार मूल खबर से दोबारा मिलाता है। उसे जो गलतियां मिलती हैं, उनमें से ज़्यादातर ठीक कर दी जाती हैं।</li>
<li>हर खबर के साथ उसका स्रोत और मूल खबर का लिंक होता है।</li>
</ol>
<p>छोटे सार AI लिखता है और वे अपने-आप छपते हैं: छपने से पहले कोई व्यक्ति हर सार नहीं जांचता। इसीलिए हर खबर के साथ मूल खबर का लिंक है। खोज के नतीजों में दूसरी वेबसाइटों की खबरों की हेडलाइन भी AI (Google का Gemma या Mistral) आसान शब्दों में लिखता है, और खबर खोलने पर उसका छोटा पैराग्राफ़ और जवाब भी; असली हेडलाइन और पूरी खबर उसी वेबसाइट पर है।</p>
<h2>सच्चाई और निष्पक्षता</h2>
<p>हम अपनी राय नहीं जोड़ते, और वो बात नहीं लिखते जो मूल खबर में नहीं है। राजनीति में हम किसी का पक्ष नहीं लेते। एक ही खबर कई वेबसाइटें छापें, तो हम उसे एक ही बार दिखाते हैं — ज़्यादातर सबसे नई वेबसाइट के हिसाब से, और उन सबके लिंक के साथ। दूसरी वेबसाइट से लिए गए जवाब के साथ उसका नाम होता है। मिलती-जुलती खबरें हमारा रोबोट ढूंढता है। उनमें से किन खबरों में एक ही बात है, यह Google Gemini (AI) तय करता है।</p>
<h2>गलती सुधार</h2>
<p>गलती दिखे तो खबर का लिंक ${mail} पर भेजें। हम 24 घंटे में जवाब देने की कोशिश करते हैं। छोटी गलती सीधे ठीक की जाती है; बड़ी गलती ठीक करने पर खबर के सबसे ऊपर तारीख के साथ <b>सुधार</b> लिखा जाता है। अगर पूरा सार ही गलत हो, तो उसे दोबारा लिखा या हटा दिया जाता है।</p>
<h2>स्वतंत्रता</h2>
<p>कोई हमें कोई खबर छापने, बदलने या छिपाने के लिए पैसे नहीं देता। विज्ञापन Google AdSense के होते हैं; उनसे यह तय नहीं होता कि कौन-सी खबर छपेगी।</p>`,
      en: `<h1>Editorial Policy</h1>
<p><i>Last updated: 2 January 2027</i></p>
<h2>Who we are</h2>
<p><b>The Simplest News</b> (${site.domain})${name ? ` · <b>${titleEn}:</b> ${name}` : ""}. The editor is responsible for everything the site publishes. Contact: ${mail}</p>
<h2>What we publish</h2>
<p>News that matters for people's money, work and rights${groups.length ? `, in ${groups.length} topics: ${topics("en")}` : ""}. Other news (sports, films, crime, accidents, weather, religion…) is left out.</p>
<h2>Where the news comes from</h2>
<p>The public RSS feeds of established Indian and world news organisations — national and regional newspapers, TV channels and news websites such as NDTV, The Hindu, ThePrint, India Today, BBC Hindi and Aaj Tak. We don't read pages of websites that ask robots to stay away (robots.txt).</p>
<h2>How a story is written</h2>
<ol>
<li>Every 30 minutes our robot collects new headlines.</li>
<li>Google Gemini (AI) sorts each headline into our topics (when Gemini is busy, free AI on Cloudflare does it); the rest is left out.</li>
<li>Gemini (or ${backup}, when Gemini is busy) reads the original article and writes the shortest headline, one short paragraph and short answers to 15 questions (what, who, whom, whose, when, why, which, where, how, how many, how much, how long, how often, how far and how old) in Hindi and English — using only facts from the original. When the original does not say something, the answer is “Not mentioned”.</li>
<li>Another AI model from Google compares most new summaries with the original article once more. Most of the mistakes that it finds are corrected.</li>
<li>Every story shows its source and links to the original article.</li>
</ol>
<p>The short versions are written by AI and published automatically: a person does not check each one before it appears. That is why every story links to the original. In search results, AI (Google's Gemma or Mistral) also writes the headlines of other websites' stories in simple words, and a short paragraph and the answers when you open one; the original headline and the full story are on that website.</p>
<h2>Accuracy and fairness</h2>
<p>We add no opinions and nothing that the original story does not say. We don't take sides in politics. When several websites report the same news, we show it only once — mostly as the newest of them tells it, with the links of all. An answer that comes from another website has its name next to it. Our robot finds the stories that are alike, and Google Gemini (AI) decides which of them tell the same news.</p>
<h2>Corrections</h2>
<p>Found a mistake? Send the story's link to ${mail}. We aim to reply within 24 hours. Small mistakes are simply put right; an important correction gets a dated <b>Correction</b> note at the top of the story. A story that is wrong as a whole is written again or removed.</p>
<h2>Independence</h2>
<p>No one pays us to publish, change or hide a story. Ads come from Google AdSense and don't decide which stories appear.</p>`,
    },
    {
      slug: "privacy",
      title: "Privacy Policy · प्राइवेसी पॉलिसी",
      hi: `<h1>प्राइवेसी पॉलिसी</h1>
<p>अपडेट: ${updated}</p>
<h2>आपकी जगह (Location)</h2>
<p>आपके ज़िले और राज्य की खबरें दिखाने के लिए:</p>
<ul>
<li><b>GPS से:</b> अगर आप “मेरी जगह ढूंढें (GPS)” दबाते हैं और अनुमति देते हैं, तो आपका फ़ोन जगह का नाम खुद ढूंढता है, हमारी अपनी साइट की नक्शा फ़ाइलों से। (इसके लिए वह हमारी साइट से आपके आसपास के बड़े इलाके का नक्शा लेता है, करीब 100 किलोमीटर का।) आपकी सही जगह किसी को नहीं भेजी जाती और कहीं सेव नहीं होती।</li>
<li><b>लिखकर या चुनकर:</b> आप जो शहर, तहसील, ज़िला या पिन कोड लिखते हैं, वह भी आपके फ़ोन में ही ढूंढा जाता है।</li>
<li>सिर्फ़ राज्य, ज़िले और शहर या तहसील के नाम रखे जाते हैं, और वे आपके अपने फ़ोन या कंप्यूटर में ही रहते हैं (ब्राउज़र की localStorage में)। वे हमारे पास नहीं आते।</li>
<li><b>पहला अंदाज़ा:</b> जब तक आपने अपनी जगह नहीं चुनी है, BigDataCloud आपके इंटरनेट पते (IP) से आपके शहर का अंदाज़ा लगाता है। यह अंदाज़ा ज़्यादा से ज़्यादा 7 दिन चलता है और आपके फ़ोन में ही रहता है। जगह चुनने के बाद BigDataCloud से कुछ नहीं पूछा जाता।</li>
</ul>
<p>नक्शे और नाम कहां से आते हैं: <a href="${base}/about/">हमारे बारे में</a>।</p>
<h2>आपकी पसंद</h2>
<p>भाषा, लाइट/डार्क, और "आपकी पसंद" क्रम के लिए आपने कौन-सी खबरें खोलीं — यह सब सिर्फ़ आपके ब्राउज़र में रहता है।</p>
<h2>खोज (Search)</h2>
<p>आप जो शब्द खोजते हैं, उनसे हमारी अपनी खबरें आपके ब्राउज़र में ही खोजी जाती हैं। दूसरी न्यूज़ वेबसाइटों की खबरें दिखाने के लिए आपके खोजे गए अंग्रेज़ी शब्द GDELT Project (api.gdeltproject.org, एक मुफ़्त और खुला समाचार डेटाबेस) को भी भेजे जाते हैं; हर वेबसाइट की तरह वह आपका इंटरनेट पता (IP) देख सकता है। "Google News पर देखें" दबाने पर वही शब्द Google News पर खुलते हैं। हिंदी में खोजे गए शब्द, मिली हुई हेडलाइनें और आप जो खबर खोलें उसका पता Cloudflare पर चलने वाले हमारे अपने छोटे प्रोग्राम को जाते हैं: वह हिंदी शब्दों का अंग्रेज़ी में अनुवाद करता है और AI से हेडलाइन, छोटा पैराग्राफ़ और जवाब आसान शब्दों में लिखवाता है। Cloudflare आपका इंटरनेट पता (IP) देख सकता है। हम आपकी खोजें अपने पास नहीं रखते।</p>
<h2>फ़ोटो</h2>
<p>खबरों की फ़ोटो मूल समाचार वेबसाइटों की हैं और छोटे आकार में wsrv.nl सेवा से लोड होती हैं। वेबसाइट का फ़ॉन्ट (Mukta) Google Fonts से लोड होता है।</p>
<h2>विज्ञापन (Google AdSense)</h2>
<p>हम Google AdSense से विज्ञापन दिखाते हैं। Google समेत तीसरे पक्ष के विक्रेता कुकीज़ का इस्तेमाल करके आपकी इस वेबसाइट या दूसरी वेबसाइटों पर पिछली विज़िट के आधार पर विज्ञापन दिखाते हैं। Google की विज्ञापन कुकीज़ से Google और उसके पार्टनर आपको इस साइट और इंटरनेट की दूसरी साइटों पर विज़िट के आधार पर विज्ञापन दिखा पाते हैं। आप <a href="https://www.google.com/settings/ads" rel="noopener">Google Ads Settings</a> पर जाकर पर्सनलाइज़्ड विज्ञापन बंद कर सकते हैं। ज़्यादा जानकारी: <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">Google हमारे पार्टनर की साइटों के डेटा का इस्तेमाल कैसे करता है</a>।</p>
${gaHi}<h2>होस्टिंग</h2>
<p>यह वेबसाइट GitHub Pages पर चलती है। GitHub सुरक्षा के लिए विज़िटर का IP पता लॉग कर सकता है।</p>
<h2>बच्चे</h2>
<p>हम जानबूझकर बच्चों की कोई निजी जानकारी नहीं लेते।</p>
<h2>संपर्क</h2>
<p>${mail}</p>`,
      en: `<h1>Privacy Policy</h1>
<p>Updated: ${updated}</p>
<h2>Your location</h2>
<p>To show the news of your district and state:</p>
<ul>
<li><b>With GPS:</b> if you tap “Find my place (GPS)” and allow it, your phone finds the name of the place by itself, with map files from our own site. (For this it loads the map of a wide area around you from our site, about 100 km across.) Your exact position is not sent to anybody and is not stored.</li>
<li><b>By typing or tapping:</b> the town, tehsil, district or PIN code that you type is looked up on your phone too.</li>
<li>Only the names of your state, district and town or tehsil are kept, and only on your own phone or computer (in the browser's localStorage). They don't come to us.</li>
<li><b>The first guess:</b> as long as you have not set your place, BigDataCloud guesses your town from your internet (IP) address. This guess is used for 7 days at most and stays on your phone. After you have set your place, BigDataCloud is not asked anything.</li>
</ul>
<p>Where the maps and names come from: <a href="${base}/about/">About us</a>.</p>
<h2>Your preferences</h2>
<p>Your language, light/dark choice, and the stories you open (used for the "Relevant" order) stay only in your browser.</p>
<h2>Search</h2>
<p>The words you search for are looked up in our own news inside your browser. To show news from other news websites, your English search words are also sent to the GDELT Project (api.gdeltproject.org, a free and open news database); like any website, it can see your internet (IP) address. Tapping "See all news … on Google News" opens the same words on Google News. Hindi search words, the headlines that were found and the address of a story you open go to our own small program on Cloudflare: it translates the Hindi words into English and lets AI write the headlines, a short paragraph and the answers in simple words. Cloudflare can see your internet (IP) address. We don't keep your searches.</p>
<h2>Photos</h2>
<p>Story photos belong to the original news websites and load in a small size through the wsrv.nl service. The website's font (Mukta) loads from Google Fonts.</p>
<h2>Advertising (Google AdSense)</h2>
<p>We show ads from Google AdSense. Third-party vendors, including Google, use cookies to serve ads based on a user's prior visits to this website or other websites. Google's use of advertising cookies enables it and its partners to serve ads to users based on their visit to this site and/or other sites on the Internet. You can opt out of personalised advertising in <a href="https://www.google.com/settings/ads" rel="noopener">Google Ads Settings</a>. More: <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">How Google uses information from sites that use its services</a>.</p>
${gaEn}<h2>Hosting</h2>
<p>This website runs on GitHub Pages. GitHub may log visitors' IP addresses for security.</p>
<h2>Children</h2>
<p>We don't knowingly collect personal information from children.</p>
<h2>Contact</h2>
<p>${mail}</p>`,
    },
    {
      slug: "terms",
      title: "Terms · शर्तें",
      hi: `<h1>इस्तेमाल की शर्तें</h1>
<ul>
<li>यहां हर खबर का छोटा सार AI ने लिखा है। इसमें गलती हो सकती है; पूरी और सही जानकारी के लिए मूल खबर पढ़ें।</li>
<li>मूल खबरें, फ़ोटो और वीडियो उनके प्रकाशकों के हैं। छोटे सार और सवालों के जवाब © The Simplest News।</li>
<li>इस वेबसाइट की सामग्री को बड़ी मात्रा में कॉपी या स्क्रैप करना मना है।</li>
<li>दूसरी वेबसाइटों के लिंक की सामग्री के लिए हम ज़िम्मेदार नहीं हैं।</li>
<li>ये शर्तें भारत के कानून के अनुसार हैं।</li>
</ul>`,
      en: `<h1>Terms of use</h1>
<ul>
<li>Every short summary here is written by AI. It can contain mistakes; read the original story for complete and correct information.</li>
<li>Original stories, photos and videos belong to their publishers. The short summaries and the answers are © The Simplest News.</li>
<li>Copying or scraping this website's content in bulk is not allowed.</li>
<li>We are not responsible for the content of other websites we link to.</li>
<li>These terms are governed by the laws of India.</li>
</ul>`,
    },
    {
      slug: "disclaimer",
      title: "Disclaimer · अस्वीकरण",
      hi: `<h1>अस्वीकरण</h1>
<p>The Simplest News पर खबरें दूसरी समाचार वेबसाइटों से ली जाती हैं और AI (Google Gemini, या Gemini व्यस्त हो तो ${backup}) उनका छोटा सार लिखता है। हम हर सार की जांच इंसान से नहीं कराते, इसलिए गलती हो सकती है।</p>
<p>शेयर बाज़ार, पैसे या कानून से जुड़ी खबरें सिर्फ़ जानकारी के लिए हैं — यह निवेश या कानूनी सलाह नहीं है।</p>
<p>कोई खबर गलत लगे या हटवानी हो तो ${mail} पर लिखें।</p>`,
      en: `<h1>Disclaimer</h1>
<p>News on The Simplest News comes from other news websites, and AI (Google Gemini, or ${backup} when Gemini is busy) writes the short summaries. Summaries are not checked by a person, so they can contain mistakes.</p>
<p>Stories about the stock market, money or law are for information only — not investment or legal advice.</p>
<p>If a story looks wrong or should be removed, write to ${mail}.</p>`,
    },
  ];
}
