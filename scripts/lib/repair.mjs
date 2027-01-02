// The repairs of a story's texts that need no AI, together: wrong amounts (amounts.mjs), answers that don't fit their question or
// name a wrong day (answers.mjs), and small slips (letters.mjs). A new story gets them as soon as the AI has answered, and once
// more when the second reading has changed something. The stories that are saved already get them once, the older days, too.
import { fixAmounts } from "./amounts.mjs";
import { repairAnswers } from "./answers.mjs";
import { fixSmall } from "./letters.mjs";

// A higher number: all saved stories are looked through once more (after an improvement of one of the three)
export const TEXT_CHECK = 1;

// The newspaper's own words, to compare with. Of a saved story only the headline and the summary are known, of an older day nothing
export const ownText = (s) => [s.t, s.x].filter(Boolean).join(" . ");

// Returns the amounts that were changed: [[wrong, right], …]
export function repairTexts(s, own = ownText(s)) {
  if (!s.a) return [];
  // (when nobody can read its Hindi, there is nothing to compare)
  const sums = s.bad ? [] : fixAmounts(s.a, own);
  if (!s.bad) repairAnswers(s);
  fixSmall(s.a); // (at the end: "Monday, December 22, 2026." has lost its wrong weekday, and then its full stop)
  return sums;
}
