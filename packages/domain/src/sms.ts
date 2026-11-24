/** The required opt-out instruction is stored and sent exactly once at the end. */
export function withSmsOptOut(value: string) {
  const body = value
    .trim()
    .replace(/(?:\s*لغو\s*(?:۱۱|11|١١))+\s*$/u, "")
    .trimEnd();
  return body ? `${body}\nلغو۱۱` : "لغو۱۱";
}

export function smsSendingWindow(now = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Tehran",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  const allowed = hour >= 7 && hour < 22;
  if (allowed) return { allowed, nextAllowedAt: now };
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  // Iran uses UTC+03:30 year-round.
  const morning = new Date(`${date}T07:00:00+03:30`);
  return {
    allowed,
    nextAllowedAt: new Date(morning.getTime() + (hour >= 22 ? 86400000 : 0)),
  };
}
