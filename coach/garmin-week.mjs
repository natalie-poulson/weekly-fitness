#!/usr/bin/env node
// coach/garmin-week.mjs: turns one week of Garmin numbers into the check-in summary and the history.json `garmin` block.
// Claude gathers the numbers from the Garmin Connect MCP (all calls in parallel, see .claude/commands/weekly-checkin.md),
// writes them to a scratch JSON file and runs this script. Reads nothing else; writes nothing.
//
//   node coach/garmin-week.mjs <file.json> [--json]
//
// <file.json>:
// {
//   "weekOf": "2026-12-06",                      // the Sunday that ends the week
//   "stepGoal": 7500,
//   "intensityMin": 92,                          // get_weekly_intensity_minutes total_minutes (vigorous counts double)
//   "days": [                                    // Mon..Sun
//     { "date": "2026-11-30", "steps": 7784, "restingHr": 53, "sleepScore": 83, "bodyBatteryAtWake": 100, "hrvStatus": "BALANCED" }
//   ],
//   "baselineRestingHr": [63, 61, ...],          // daily resting HR for the 4 weeks before (sleep summaries), missing days left out
//   "rides": [                                   // each cycling activity (swims: "type": "swim")
//     { "date": "2026-11-30", "day": "mon", "type": "bike", "minutes": 36, "zoneSec": [81, 886, 421, 471, 277] }
//   ]
// }
//
// Recovery uses Body Battery at wake (bodyBatteryAtWakeTime in get_user_summary), as in coach/RULES.md.

import { readFileSync } from 'node:fs';

const [file, ...rest] = process.argv.slice(2);
if (!file) { console.error('Use: node coach/garmin-week.mjs <file.json> [--json]'); process.exit(1); }
const G = JSON.parse(readFileSync(file, 'utf8'));
const days = Array.isArray(G.days) ? G.days : [];
const avg = xs => { const v = xs.filter(x => typeof x === 'number' && isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const r0 = x => (x == null ? null : Math.round(x));

const avgSteps = r0(avg(days.map(d => d.steps)));
const avgSleepScore = r0(avg(days.map(d => d.sleepScore)));
const avgBodyBattery = r0(avg(days.map(d => d.bodyBatteryAtWake)));
const avgRestingHr = r0(avg(days.map(d => d.restingHr)));
const baseline = avg(G.baselineRestingHr || []);
const restingHrBaseline = r0(baseline);
const rhrHigh = baseline == null ? [] : days.filter(d => typeof d.restingHr === 'number' && d.restingHr >= baseline + 5).map(d => d.date);
const hrvLow = days.filter(d => /^(LOW|POOR|UNBALANCED_LOW)/i.test(String(d.hrvStatus || ''))).map(d => d.date);
const hrvKnown = days.some(d => d.hrvStatus);

// Ride zones: share of time per zone (warm-up and cool-down included; RULES.md checks are judged from these)
const rides = (G.rides || []).map(r => {
  const z = r.zoneSec || [], tot = z.reduce((a, b) => a + (b || 0), 0) || 1;
  const pct = z.map(s => Math.round((s || 0) / tot * 100));
  const min = z.map(s => Math.round((s || 0) / 60 * 10) / 10);
  return { ...r, pct, min, z45min: Math.round(((z[3] || 0) + (z[4] || 0)) / 60 * 10) / 10, z12pct: (pct[0] || 0) + (pct[1] || 0), z3plusMin: Math.round(((z[2] || 0) + (z[3] || 0) + (z[4] || 0)) / 60 * 10) / 10 };
});

const signals = {
  recovery: avgBodyBattery != null && avgSleepScore != null ? (avgBodyBattery >= 55 && avgSleepScore >= 72 ? 'green' : 'amber') : 'unknown'
};
const garmin = { avgSteps, stepGoal: G.stepGoal ?? null, intensityMin: G.intensityMin ?? null, avgBodyBattery, avgSleepScore, avgRestingHr, restingHrBaseline };
const out = { weekOf: G.weekOf, garmin, signals, earlyDeload: { restingHrDays: rhrHigh, hrvLowDays: hrvLow, restingHrTrigger: rhrHigh.length >= 3, hrvTrigger: hrvKnown && hrvLow.length >= 3 }, rides, stepsBeatGoal: G.stepGoal ? avgSteps > G.stepGoal : null };

if (rest.includes('--json')) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }

console.log(`Garmin · week ending ${G.weekOf || '?'} · ${days.length} day(s)`);
console.log(`  Steps ${avgSteps?.toLocaleString() ?? '—'}/day (goal ${G.stepGoal?.toLocaleString() ?? '—'}${out.stepsBeatGoal ? ', beat it' : ''}) · intensity ${G.intensityMin ?? '—'} min`);
console.log(`  Recovery ${signals.recovery}: Body Battery at wake ${avgBodyBattery ?? '—'} (≥55) · Sleep Score ${avgSleepScore ?? '—'} (≥72)`);
console.log(`  Resting HR ${avgRestingHr ?? '—'} (baseline ${restingHrBaseline ?? '—'}) · 5+ above baseline on ${rhrHigh.length} day(s)${rhrHigh.length >= 3 ? ' → early DELOAD trigger' : ''}`);
console.log(`  HRV: ${hrvKnown ? `low on ${hrvLow.length} day(s)${hrvLow.length >= 3 ? ' → early DELOAD trigger' : ''}` : 'not reported'}`);
for (const r of rides) console.log(`  ${r.day || r.date} ${r.type || 'bike'} ${r.minutes ?? '?'} min · Z1-5 ${r.min.join('/')} min · Z4-5 ${r.z45min} min · Z1-2 ${r.z12pct}% · Z3+ ${r.z3plusMin} min`);
console.log(`\nhistory.json garmin: ${JSON.stringify(garmin)}`);
