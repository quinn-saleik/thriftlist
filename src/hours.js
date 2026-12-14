// Parses free-text hours like "Mon-Sat 9am-8pm; Sun 12-6pm" into a weekly schedule,
// and answers "open now?" in Nashville time. Anything it can't read returns null (unknown).

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const GROUPS = {
  daily: [0, 1, 2, 3, 4, 5, 6],
  weekdays: [1, 2, 3, 4, 5],
  weekends: [0, 6],
};

function dayIndex(s) {
  return DAYS.indexOf(s.slice(0, 3).toLowerCase());
}

function expandDays(spec) {
  const out = new Set();
  for (const part of spec.split(/,|&/).map((p) => p.trim().toLowerCase()).filter(Boolean)) {
    if (GROUPS[part]) { GROUPS[part].forEach((d) => out.add(d)); continue; }
    const m = part.match(/^([a-z]{3})[a-z]*\s*-\s*([a-z]{3})[a-z]*$/);
    if (m) {
      const a = dayIndex(m[1]), b = dayIndex(m[2]);
      if (a < 0 || b < 0) return null;
      for (let d = a; ; d = (d + 1) % 7) { out.add(d); if (d === b) break; }
      continue;
    }
    const d = dayIndex(part);
    if (d < 0 || !/^[a-z]{3}[a-z]*$/.test(part)) return null;
    out.add(d);
  }
  return out.size ? [...out] : null;
}

// "9am" -> 540, "5:45pm" -> 1065. Bare numbers get a guessed am/pm.
function toMinutes(t, role, startMin) {
  const m = t.trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|noon)?$/);
  if (!m) return null;
  let h = +m[1];
  const min = +(m[2] || 0);
  let suf = m[3];
  if (suf === "noon") suf = "pm";
  if (!suf) {
    if (role === "start") suf = h >= 8 && h < 12 ? "am" : "pm";
    else suf = h === 12 ? "pm" : startMin != null && h * 60 + min <= startMin ? "pm" : h < 12 && h <= 11 ? "pm" : "am";
  }
  if (h === 12) h = 0;
  if (suf === "pm") h += 12;
  return h * 60 + min;
}

export function parseHours(text) {
  if (!text) return null;
  const clean = text.replace(/\(.*?\)/g, "").trim();
  if (!clean) return null;
  const week = Array.from({ length: 7 }, () => null); // null = unknown, [] = closed, [[a,b]] = open
  let any = false;
  for (const seg of clean.split(";").map((s) => s.trim()).filter(Boolean)) {
    // "Mon by appt" leaves that day unknown but keeps the rest of the schedule.
    const appt = seg.match(/^([A-Za-z,&\s-]+?)\s+by (?:appt|appointment)$/i);
    if (appt && expandDays(appt[1])) continue;
    const closed = seg.match(/^(.*?)\s+closed$/i) || seg.match(/^closed\s+(.*)$/i);
    if (closed) {
      const days = expandDays(closed[1]);
      if (!days) return null;
      days.forEach((d) => (week[d] = []));
      any = true;
      continue;
    }
    const m = seg.match(/^([A-Za-z,&\s-]+?)\s+(\d[\d:]*\s*(?:am|pm)?)\s*-\s*(\d[\d:]*\s*(?:am|pm)?)$/i);
    if (!m) return null;
    const days = expandDays(m[1]);
    if (!days) return null;
    let a = toMinutes(m[2], "start");
    // A start with no suffix borrows the end's suffix when that makes sense ("1-5pm", "12-6pm").
    if (!/am|pm/i.test(m[2]) && /pm/i.test(m[3])) {
      const h = +m[2].split(":")[0];
      a = toMinutes(m[2] + (h === 12 || h < 8 ? "pm" : "am"), "start");
    }
    const b = toMinutes(m[3], "end", a);
    if (a == null || b == null || b <= a) return null;
    days.forEach((d) => (week[d] = [[a, b]]));
    any = true;
  }
  if (!any) return null;
  // When a schedule lists open days, days it leaves out are closed ("Thu-Sat 10am-5pm").
  if (week.some((d) => d && d.length)) return week.map((d) => d ?? []);
  return week;
}

export function nashvilleNow(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23",
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t).value;
  return { day: dayIndex(get("weekday")), min: +get("hour") * 60 + +get("minute") };
}

const fmt = (m) => {
  const h = Math.floor(m / 60), mm = m % 60;
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}${mm ? ":" + String(mm).padStart(2, "0") : ""}${h < 12 ? "am" : "pm"}`;
};

// Returns { open: true|false|null, label }
export function openStatus(text, date) {
  const week = parseHours(text);
  if (!week) return { open: null, label: text ? "Check hours" : "Hours unknown" };
  const { day, min } = nashvilleNow(date);
  const today = week[day];
  if (today == null) return { open: null, label: "Check hours" };
  for (const [a, b] of today) {
    if (min >= a && min < b) return { open: true, label: `Open till ${fmt(b)}` };
    if (min < a) return { open: false, label: `Opens ${fmt(a)}` };
  }
  return { open: false, label: "Closed now" };
}
