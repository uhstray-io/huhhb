#!/usr/bin/env node
// Read-only usage summary for a maintainer-requested review.
import * as path from "node:path";
import { pathToFileURL } from "node:url";

import * as honcho_client from "./honcho_client.ts";
import { py_json_dumps, parse_cli, run_main, type CliOpt } from "./honcho_client.ts";

const __doc__ = "Summarize screened journal observations by skill. Run report [--json].";

// float fields whose integer-valued numbers must render as "0.0"/"1.0" in JSON
const F1_FLOAT_KEYS = new Set(["f1"]);

/* datetime.fromisoformat(ts.replace("Z", "+00:00")) parity — returns epoch
milliseconds, or null on a bad/absent value (ValueError/AttributeError). */
function _dt(ts: unknown): number | null {
  if (typeof ts !== "string") {
    return null; // AttributeError on .replace for non-strings
  }
  const iso = ts.replace("Z", "+00:00");
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/* timedelta.days for (now - then), both epoch ms: floor of the day count. */
function _days_between(now_ms: number, then_ms: number): number {
  return Math.floor((now_ms - then_ms) / 86400000);
}

export function field_report(now?: Date | number | null): Record<string, any>[] {
  // Only include observations admitted by the journal filters.
  const now_ms =
    now === undefined || now === null
      ? Date.now()
      : now instanceof Date
        ? now.getTime()
        : now;
  const [admitted] = honcho_client.screened_journal();

  const usages = new Map<string, Record<string, any>[]>();
  const corrections = new Map<unknown, Record<string, any>[]>();
  for (const o of admitted) {
    if (o.type === "skill-usage" && o.skill) {
      if (!usages.has(o.skill)) usages.set(o.skill, []);
      usages.get(o.skill)!.push(o);
    } else if (o.type === "correction") {
      if (!corrections.has(o.session_id)) corrections.set(o.session_id, []);
      corrections.get(o.session_id)!.push(o);
    }
  }

  const rows: Record<string, any>[] = [];
  for (const [skill, uses] of usages) {
    const runs = uses.length;
    // journal says used/partial (digest.ts); overlay record says ok/fail
    const ok = uses.filter((u) => u.outcome === "used" || u.outcome === "ok").length;
    const f1 = py_round2(Math.min(runs / 10, 1.0) * (ok / runs));

    // F2: corrections in the same session at/after this skill's use
    const pressured_sessions = new Set<unknown>();
    for (const u of uses) {
      const uts = _dt(u.ts ?? "");
      for (const c of corrections.get(u.session_id) || []) {
        const cts = _dt(c.ts ?? "");
        if (uts !== null && cts !== null && cts >= uts) {
          pressured_sessions.add(u.session_id);
        }
      }
    }

    const use_dts = uses.map((u) => _dt(u.ts ?? "")).filter((d): d is number => d !== null);
    const last_used = use_dts.length ? Math.max(...use_dts) : null;
    const unused_days = last_used !== null ? _days_between(now_ms, last_used) : null;
    rows.push({
      skill: skill,
      runs: runs,
      f1: f1,
      pressure_sessions: pressured_sessions.size,
      unused_days: unused_days,
    });
  }

  return rows.sort((a, b) => a.skill.localeCompare(b.skill));
}

export function main(): void {
  const subs: Record<string, CliOpt[]> = {
    report: [{ flag: "--json", store_true: true }],
  };
  const prog = path.basename(process.argv[1] || "usage.ts");
  const args = parse_cli(prog, __doc__, subs, process.argv.slice(2));

  const rows = field_report();
  if (args.json) {
    console.log(py_json_dumps(rows, { indent: 2, float_keys: F1_FLOAT_KEYS }));
    return;
  }
  console.log("skill\truns\tconfidence\tsessions with corrections\tdays since use");
  for (const row of rows) {
    console.log([row.skill, row.runs, row.f1, row.pressure_sessions, row.unused_days ?? "-"].join("\t"));
  }
}

function py_round2(x: number): number {
  if (!Number.isFinite(x)) return x;
  const neg = x < 0;
  const s = Math.abs(x).toFixed(20);
  const dot = s.indexOf(".");
  const digits = s.slice(0, dot) + s.slice(dot + 1, dot + 3);
  const rest = s.slice(dot + 3);
  const firstRest = rest.charCodeAt(0) - 48;
  let roundUp: boolean;
  if (firstRest > 5) {
    roundUp = true;
  } else if (firstRest < 5) {
    roundUp = false;
  } else if (rest.slice(1).replace(/0+$/, "").length > 0) {
    roundUp = true;
  } else {
    roundUp = (digits.charCodeAt(digits.length - 1) - 48) % 2 === 1;
  }
  let n = BigInt(digits);
  if (roundUp) n += 1n;
  const val = Number(n) / 100;
  return neg ? -val : val;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run_main(main);
}
