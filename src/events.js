// Events and repeating deals → a "What's on" agenda for the next few weeks. Pure functions, so they're testable.
export const EVENT_KINDS = {
  sale: { label: "Sales", one: "Sale", color: "#c8efc0" },
  popup: { label: "Pop-ups", one: "Pop-up", color: "#ffe8b3" },
  flea: { label: "Flea", one: "Flea market", color: "#ecd3e6" },
  deal: { label: "Weekly deals", one: "Repeats weekly", color: "#c8efc0" },
};
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** One entry per event per day it happens, from `today` (a Date in Nashville time) for `days` days. */
export function occurrences(events, today, days = 30) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(today, i), key = iso(d);
    for (const e of events) {
      const on = e.weekly_day != null
        ? e.weekly_day === d.getDay() && (!e.starts_on || key >= e.starts_on) && (!e.ends_on || key <= e.ends_on)
        : e.starts_on && key >= e.starts_on && key <= (e.ends_on || e.starts_on);
      // Multi-day one-off events: list once, on their first visible day.
      if (on && (e.weekly_day != null || key === e.starts_on || i === 0)) out.push({ e, date: d, key, offset: i });
    }
  }
  return out;
}

/** Group into sections: Today, Tomorrow, This weekend, Later this week, Coming up. Weekly deals only show in the first week. */
export function agenda(events, today, kind = "all") {
  const list = occurrences(events.filter((e) => kind === "all" || e.kind === kind), today, 75)
    .filter((o) => o.e.weekly_day == null || o.offset < 7);
  const dow = today.getDay();
  const toSat = (6 - dow + 7) % 7;
  const section = (o) => {
    if (o.offset === 0) return `Today · ${DAY[o.date.getDay()]}`;
    if (o.offset === 1) return `Tomorrow · ${DAY[o.date.getDay()]}`;
    if (o.offset < 7 && (o.offset === toSat || o.offset === toSat + 1)) return "This weekend";
    if (o.offset < 7) return "Later this week";
    return "Coming up";
  };
  const sections = [];
  for (const o of list) {
    const name = section(o);
    let s = sections.find((x) => x.name === name);
    if (!s) sections.push((s = { name, items: [] }));
    s.items.push(o);
  }
  return sections;
}

export function whenLabel(o) {
  const e = o.e;
  const time = e.start_time ? `${e.start_time}${e.end_time ? `–${e.end_time}` : ""}` : "All day";
  if (e.weekly_day != null) return o.offset < 2 ? time : `${DAY[o.date.getDay()]}`;
  const md = (s) => new Date(`${s}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (e.ends_on && e.ends_on !== e.starts_on) {
    const end = e.ends_on.slice(0, 7) === e.starts_on.slice(0, 7) ? String(+e.ends_on.slice(8)) : md(e.ends_on);
    return `${md(e.starts_on)}–${end}`;
  }
  return o.offset < 2 ? time : `${DAY[o.date.getDay()]} ${md(e.starts_on)}`;
}
