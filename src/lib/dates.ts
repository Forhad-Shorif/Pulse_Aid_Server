export const DHAKA_TZ = "Asia/Dhaka";

// Formats an instant as the Bangladesh calendar date key (YYYY-MM-DD).
export function toDhakaDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DHAKA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
