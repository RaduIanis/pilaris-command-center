const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const BUCHAREST = "Europe/Bucharest";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Turns the cron patterns used by the brand into short English sentences.
 * Unknown patterns fall back to the raw expression so nothing is invented.
 */
export function cronToWords(expression: string): string {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) return "Custom schedule";

  const [minute, hour, dayOfMonth, month, weekday] = parts;

  const everyN = (field: string, unit: string): string | null => {
    const match = /^\*\/(\d+)$/.exec(field);
    if (!match) return null;
    const step = Number(match[1]);
    if (!Number.isFinite(step) || step <= 1) return null;
    return `every ${step} ${unit}${step === 1 ? "" : "s"}`;
  };

  if (
    minute === "0" &&
    hour === "*" &&
    dayOfMonth === "*" &&
    month === "*" &&
    weekday === "*"
  ) {
    const step = /^\*\/(\d+)$/.exec(minute);
    if (step) return `Every ${step[1]} hours`;
    return "Every hour, on the hour";
  }

  const minutesStep = everyN(minute, "minute");
  if (minutesStep && hour === "*" && dayOfMonth === "*" && month === "*" && weekday === "*") {
    return `Every ${minutesStep.replace("every ", "")}`;
  }

  if (/^\d+$/.test(minute) && /^\d+$/.test(hour)) {
    const time = `${pad(Number(hour))}:${pad(Number(minute))}`;
    if (dayOfMonth === "*" && month === "*" && weekday === "*") {
      return `Every day at ${time}`;
    }
    if (/^\d+$/.test(weekday) && dayOfMonth === "*" && month === "*") {
      const day = DAY_NAMES[Number(weekday) % 7] ?? "Sunday";
      return `Every ${day} at ${time}`;
    }
    if (/^\d+$/.test(dayOfMonth) && month === "*" && weekday === "*") {
      return `Every month on day ${dayOfMonth} at ${time}`;
    }
  }

  if (minute === "0" && hour === "0" && dayOfMonth === "*" && month === "*" && weekday === "*") {
    return "Every day at midnight";
  }

  return "Custom schedule";
}

/* ---------- next run in a given time zone (no external library) ---------- */

function tzOffsetMs(date: Date, tz: string): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, number> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = Number(part.value);
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const asUtc = Date.UTC(
    map.year ?? 1970,
    (map.month ?? 1) - 1,
    map.day ?? 1,
    hour,
    map.minute ?? 0,
    map.second ?? 0,
  );
  return asUtc - date.getTime();
}

function wallClockMs(date: Date, tz: string): number {
  return date.getTime() + tzOffsetMs(date, tz);
}

function wallToDate(wallMs: number, tz: string): Date {
  let guess = new Date(wallMs - tzOffsetMs(new Date(wallMs), tz));
  guess = new Date(wallMs - tzOffsetMs(guess, tz));
  return guess;
}

function matchField(field: string, value: number): boolean {
  for (const part of field.split(",")) {
    if (part === "*") return true;
    const stepMatch = /^\*\/(\d+)$/.exec(part);
    if (stepMatch) {
      const step = Number(stepMatch[1]);
      if (step > 0 && value % step === 0) return true;
      continue;
    }
    const range = /^(\d+)-(\d+)$/.exec(part);
    if (range && value >= Number(range[1]) && value <= Number(range[2])) return true;
    if (/^\d+$/.test(part) && Number(part) === value) return true;
  }
  return false;
}

/** Next firing time for a 5-field cron pattern, as an ISO string. */
export function nextRunFrom(
  expression: string,
  from = new Date(),
  tz = BUCHAREST,
): string | null {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [minute, hour, dom, month, dow] = parts as [string, string, string, string, string];

  const startWall = Math.floor(wallClockMs(from, tz) / 60_000) * 60_000 + 60_000;
  const limit = startWall + 45 * 24 * 60 * 60_000;

  for (let wall = startWall; wall <= limit; wall += 60_000) {
    const probe = new Date(wall);
    if (!matchField(minute, probe.getUTCMinutes())) continue;
    if (!matchField(hour, probe.getUTCHours())) continue;
    if (!matchField(dom, probe.getUTCDate())) continue;
    if (!matchField(month, probe.getUTCMonth() + 1)) continue;
    if (!matchField(dow, probe.getUTCDay())) continue;
    return wallToDate(wall, tz).toISOString();
  }
  return null;
}

/**
 * A stored next_run is used when it is still in the future.
 * Otherwise the next run is derived from the cron pattern.
 */
export function resolveNextRun(
  cron: { cron: string; next_run: string | null },
  now = Date.now(),
): string | null {
  if (cron.next_run) {
    const stored = new Date(cron.next_run).getTime();
    if (Number.isFinite(stored) && stored > now) return cron.next_run;
  }
  return nextRunFrom(cron.cron, new Date(now));
}
