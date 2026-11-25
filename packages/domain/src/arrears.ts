import { dayDiff, today } from "./index";

export const ARREARS_LIMITS = {
  pastDue: 60,
  overdue: 180,
  doubtful: 540,
} as const;
export function daysPastDue(dueDate: string, asOf = today()) {
  return Math.max(0, dayDiff(asOf, dueDate));
}
export function categoryByDays(days: number) {
  if (days >= ARREARS_LIMITS.doubtful) return "مشکوک‌الوصول";
  if (days >= ARREARS_LIMITS.overdue) return "معوق";
  if (days >= ARREARS_LIMITS.pastDue) return "سررسید گذشته";
  if (days >= 1) return "پس از سررسید";
  return "جاری";
}
export function categoryTone(category: string) {
  if (category === "پس از سررسید") return "warning";
  if (["سررسید گذشته", "معوق", "مشکوک‌الوصول"].includes(category)) return "danger";
  return category === "تسویه‌شده" ? "success" : "blue";
}
export function installmentCategory(
  row: { dueDate: string; remaining: string },
  asOf = today(),
) {
  return row.remaining === "0"
    ? "تسویه‌شده"
    : categoryByDays(daysPastDue(row.dueDate, asOf));
}
