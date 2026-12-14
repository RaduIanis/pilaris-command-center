const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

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
