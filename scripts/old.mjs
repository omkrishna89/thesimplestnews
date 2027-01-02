// The days that are more than 7 days old (see lib/old-store.mjs). The robot runs this twice:
//   node scripts/old.mjs get    before the news is read: which days are saved in the branch "old"?
//   node scripts/old.mjs save   after it: saves the days that have left the 7 newest, and new corrections in the saved ones
import { loadCorrections } from "./lib/corrections.mjs";
import { loadDB } from "./lib/db.mjs";
import { look, save } from "./lib/old-store.mjs";
import { log } from "./lib/util.mjs";

const what = process.argv[2];
if (what === "get") await look();
else if (what === "save") {
  try {
    const db = loadDB();
    save(db, loadCorrections(db.followed));
  } catch (e) {
    log(`[old] not saved, the next run tries again: ${e.message}`);
    process.exitCode = 1;
  }
} else throw new Error("node scripts/old.mjs get|save");
