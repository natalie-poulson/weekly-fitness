#!/usr/bin/env node
// Builds the "Good Eggs Coach rules" doc that the Claude app Project reads from Google Drive, so Good Eggs
// suggestions work from the phone without the Mac. One source of truth: everything here is generated from
// coach/MEAL-RULES.md ("Good Eggs weeks"), .claude/commands/good-eggs.md (heart-health limits) and
// coach/meal-prefs.local.json (food rules, favorites, delivery). Nobody edits the Drive doc by hand.
//
// Private: no weight, calorie targets or other health numbers go in (portions are simple rules), but food
// preferences and the delivery ZIP do, so the output is a .local file and only goes to Natalie's own Drive.
//
//   node coach/good-eggs-brief.mjs                 writes coach/good-eggs-brief.local.md, says if Drive needs it
//   node coach/good-eggs-brief.mjs --mark-synced   after the Drive doc was updated: records the hash and date
//
// Drive ids and the last synced hash live in coach/good-eggs-drive.local.json:
//   { "folderId", "rulesDocId", "lastHash", "lastSynced" }
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = f => path.join(ROOT, f);
const OUT = P('coach/good-eggs-brief.local.md');
const DRIVE = P('coach/good-eggs-drive.local.json');

const prefs = JSON.parse(fs.readFileSync(P('coach/meal-prefs.local.json'), 'utf8'));
const mealRules = fs.readFileSync(P('coach/MEAL-RULES.md'), 'utf8');
const geCmd = fs.readFileSync(P('.claude/commands/good-eggs.md'), 'utf8');

function section(md, heading) {
  const i = md.indexOf(heading);
  if (i < 0) throw new Error(`Missing section "${heading}": update good-eggs-brief.mjs`);
  const rest = md.slice(i + heading.length);
  const end = rest.search(/\n#{1,3} |\n\d+\. \*\*|\n5\. Portions/);
  return (end < 0 ? rest : rest.slice(0, end)).trim();
}
// Mac-only details (file names, plan fields) mean nothing in the Project: drop them.
const clean = s => s
  .replace(/\s*\([^()]*\)/g, m => /`|\.(json|mjs|md)\b/.test(m) ? '' : m)
  .replace(/;\s*pantry items the kit needs from home[^\n]*/g, '.')
  .replace(/^- Good Eggs items in a meal's ingredients get[^\n]*\n?/m, '')
  .replace(/`/g, '')
  .replace(/[ \t]+$/gm, '');

const ge = prefs.household?.goodEggs || {};
const R = prefs.rules || {}, D = prefs.diet || {};
const DAY = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' };
const days = a => (a || []).map(d => DAY[d] || d).join(', ');
const list = a => (a || []).join(', ');

const favs = (prefs.goodEggsFavorites || []).map(f =>
  `- ${f.name} (${f.type}${f.servings ? `, ${f.servings} servings` : ''}${f.rating ? `, ${f.rating}★` : ''}${f.lastHad ? `, last had ${f.lastHad}` : ''}): ${f.url}${f.notes ? `\n  Notes: ${f.notes}` : ''}`);

const body = `# Good Eggs Coach rules

Generated on the Mac from the meal rules. Do not edit by hand: changes are made on the Mac and this doc is rebuilt.

## Your job

Help Natalie pick Good Eggs meal kits for her and her partner B when she's away from her Mac (for example at an airport). Suggestions only: never log in, add to a cart, check out or place an order. She orders in the Good Eggs app herself.

At the start of every chat, say which date these rules are from (the "Rules updated" line at the end). If it's more than 2 weeks old, mention it.

## Delivery

- One order, one delivery day: default ${DAY[ge.defaultDeliveryDay] || 'Mon'}. Delivery ZIP ${ge.deliveryZip || '(ask)'}.
- Prefer: ${ge.prefer || 'meal kits'}.
- Read each product page and confirm it lists the delivery date she'll order for. Pages default to another ZIP, so say availability for her ZIP is unconfirmed.

## Good Eggs weeks (from the meal rules)

${clean(section(mealRules, '## Good Eggs weeks'))}

## Food rules (both people)

- Never: ${list(R.noShellfish)} or any other shellfish; cured or processed meat (${list(R.noCuredOrProcessedMeats)}).
- Dislikes: ${list(prefs.dislikes)}.
- No chile heat for Natalie. Mild chiles are fine (${list(D.mildChilesOk)}). Serve hot chile on the side for B, who likes heat.
- Pork only as nitrate-free sausage. Red meat (${list(R.redMeat?.includes)}) is limited by month: pick at most 1 red-meat kit per order; the Mac checks the monthly limits.
- Chicken sausage at most ${R.sausage?.chickenPerWeekMax ?? 1} a week. Olives: ${R.olives || 'Castelvetrano only'}.
- Fish is eaten fresh only on ${days(R.freshFishDays)}; any other night it's frozen on delivery and thawed the night before. Fish is never a leftover.
- Aim for ${R.fishMealsPerWeekMin ?? 2} fish dinners and ${R.vegetarianDinnersPerWeek ?? 2} vegetarian dinners in a full week (fewer when Good Eggs covers only some nights; the Mac balances the rest).
- Style: ${D.style || 'Mediterranean'}; often ${list(D.cuisines?.often)}; sometimes ${list(D.cuisines?.sometimes)}.

## Heart-health limits

${clean(section(geCmd, '4. Heart-health limits:')).replace(/^\s{3}/gm, '')}

## Portions (simple rules)

- Natalie's dinner: 35–40 g protein, about half the plate vegetables.
- B eats more: give him the larger share. A 3-serving kit splits about 1¼ for Natalie and 1¾ for B; a 2-serving kit about 40% Natalie, 60% B, with a side salad for Natalie.
- No leftovers except a planned Wednesday lunch from a non-fish kit.

## Favorites (suggest these first when in stock, marked ★)

${favs.length ? favs.join('\n') : '- none yet'}

## How to present options

Show about 3 kits, favorites first. For each: name and Good Eggs link, cook time, price, servings, and per person kcal, protein, saturated fat and sodium (Good Eggs doesn't publish sodium or saturated fat: estimate them and say so), plus anything needed from home. Say which night each one fits and whether fish needs freezing.

## When she says "save it" (after ordering)

Create a new Google Doc in the same Drive folder as this doc, titled "Good Eggs order YYYY-MM-DD" (the delivery date), with exactly this layout (fill in the brackets; one Kits line per kit):

\`\`\`
STATUS: NEW
Delivery: [weekday and date]
Ordered on: [today's date]
Kits:
- [name] | [Good Eggs link] | [servings] | [night it's for, e.g. Mon dinner] | [notes, e.g. freeze on delivery]
Other items: [anything else in the order, or none]
Notes: [anything Natalie said to remember]
\`\`\`

Then tell her it's saved and that the Mac will pick it up at the next /good-eggs or /meal-plan. Never edit or delete older order docs, and never edit this rules doc.
`;

const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 12);
const drive = fs.existsSync(DRIVE) ? JSON.parse(fs.readFileSync(DRIVE, 'utf8')) : {};
const today = new Date().toLocaleDateString('en-CA');

if (process.argv.includes('--mark-synced')) {
  fs.writeFileSync(DRIVE, JSON.stringify({ ...drive, lastHash: hash, lastSynced: today }, null, 2) + '\n');
  console.log(`Recorded: Drive rules doc synced ${today} (${hash}).`);
  process.exit(0);
}

const doc = `${body}\nRules updated: ${hash === drive.lastHash && drive.lastSynced ? drive.lastSynced : today} (version ${hash})\n`;
fs.writeFileSync(OUT, doc);
console.log(`Wrote ${path.relative(ROOT, OUT)} (version ${hash}).`);
if (!drive.rulesDocId) console.log('Drive: no rules doc yet. Create it (see /good-eggs "Phone handoff"), save the ids in coach/good-eggs-drive.local.json, then run with --mark-synced.');
else if (drive.lastHash === hash) console.log(`Drive: up to date (synced ${drive.lastSynced}).`);
else console.log(`Drive: CHANGED since ${drive.lastSynced || 'never'}. Replace the content of doc ${drive.rulesDocId} with this file, then run with --mark-synced.`);
