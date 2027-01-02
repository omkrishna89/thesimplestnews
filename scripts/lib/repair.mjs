// The repairs of a story's texts that need no AI, together: small slips (letters.mjs), wrong amounts (amounts.mjs), and answers
// that don't fit their question or name a wrong day (answers.mjs). A new story gets them as soon as the AI has answered, and once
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
  fixSmall(s.a);
  if (s.bad) return []; // (nobody can read its Hindi, so there is nothing to compare)
  const sums = fixAmounts(s.a, own);
  repairAnswers(s);
  return sums;
}
