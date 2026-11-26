import Decimal from "decimal.js";
import jalaali from "jalaali-js";
export { Decimal };
export { repaymentSummary, type ReportInstallment } from "./report";
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export const digits = (s: string) =>
  s
    .replace(/[۰-۹]/g, (x) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(x)))
    .replace(/[٠-٩]/g, (x) => String("٠١٢٣٤٥٦٧٨٩".indexOf(x)));
export function iso(value: string | Date): string {
  return typeof value === "string"
    ? value.slice(0, 10)
    : value.toISOString().slice(0, 10);
}
export function localDate(value: string | Date) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return value;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}
export function today() {
  return localDate(new Date());
}
export function dayDiff(a: string, b: string) {
  return Math.round((Date.parse(iso(a)) - Date.parse(iso(b))) / 86400000);
}
export function addDays(date: string, n: number) {
  return new Date(Date.parse(iso(date)) + n * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function toJalali(date: string | Date) {
  const [y, m, d] = localDate(date).split("-").map(Number);
  const j = jalaali.toJalaali(y, m, d);
  return `${j.jy}/${String(j.jm).padStart(2, "0")}/${String(j.jd).padStart(2, "0")}`;
}
export function fromJalali(value: string) {
  const [y, m, d] = digits(value).replace(/-/g, "/").split("/").map(Number);
  if (!jalaali.isValidJalaaliDate(y, m, d) || y < 1300 || y > 1500)
    throw new Error("تاریخ شمسی معتبر وارد کنید؛ مانند ۱۴۰۵/۰۸/۲۵");
  const g = jalaali.toGregorian(y, m, d);
  return `${g.gy}-${String(g.gm).padStart(2, "0")}-${String(g.gd).padStart(2, "0")}`;
}
export function addJalaliMonths(date: string, n: number) {
  const [y, m, d] = toJalali(date).split("/").map(Number);
  const total = y * 12 + m - 1 + n;
  const jy = Math.floor(total / 12),
    jm = (total % 12) + 1;
  const jd = Math.min(d, jalaali.jalaaliMonthLength(jy, jm));
  return fromJalali(`${jy}/${jm}/${jd}`);
}
export type LoanTerms = {
  principal: string | number;
  annualRate: string | number;
  interestMethod: string;
  count: number;
  firstDue: string;
  penaltyRate: string | number;
  penaltyMode: string;
  graceDays: number;
};
export function schedule(t: LoanTerms) {
  const p = new Decimal(t.principal),
    r = new Decimal(t.annualRate).div(1200),
    n = t.count;
  if (
    !p.isInteger() ||
    p.lte(0) ||
    p.gt("900000000000000") ||
    !Number.isInteger(n) ||
    n < 1 ||
    n > 360 ||
    r.lt(0) ||
    r.gt(1)
  )
    throw new Error("مبلغ، نرخ یا تعداد اقساط معتبر نیست");
  if (!["ANNUITY", "FLAT", "ZERO"].includes(t.interestMethod))
    throw new Error("روش محاسبه معتبر نیست");
  let balance = p;
  const flatInterest = p.mul(r).mul(n).round();
  const payment =
    r.eq(0) || t.interestMethod === "ZERO"
      ? p.div(n).round()
      : t.interestMethod === "FLAT"
        ? p.plus(flatInterest).div(n).round()
        : p.mul(r).mul(r.plus(1).pow(n)).div(r.plus(1).pow(n).minus(1)).round();
  let sumInterest = new Decimal(0);
  return Array.from({ length: n }, (_, i) => {
    let interest =
      t.interestMethod === "ZERO"
        ? new Decimal(0)
        : t.interestMethod === "FLAT"
          ? i === n - 1
            ? flatInterest.minus(sumInterest)
            : flatInterest.div(n).round()
          : balance.mul(r).round();
    let principal =
      i === n - 1
        ? balance
        : t.interestMethod === "FLAT" || t.interestMethod === "ZERO"
          ? p.div(n).floor()
          : Decimal.min(balance, payment.minus(interest));
    if (principal.lt(0)) throw new Error("قسط کمتر از سود محاسبه شده است");
    balance = balance.minus(principal);
    sumInterest = sumInterest.plus(interest);
    return {
      index: i + 1,
      dueDate: addJalaliMonths(t.firstDue, i),
      principal: principal.toFixed(0),
      interest: interest.toFixed(0),
      amount: principal.plus(interest).toFixed(0),
    };
  });
}
export type LedgerEvent = {
  paidOn: string;
  base: string;
  penalty: string;
  adjustment?: string;
  credit?: string;
  newDueDate?: string;
  createdAt?: string;
};
export function penaltyFor(
  base: Decimal.Value,
  prior: Decimal.Value,
  days: number,
  rate: Decimal.Value,
  mode: string,
) {
  const b = new Decimal(base),
    p = new Decimal(prior),
    r = new Decimal(rate).div(100);
  if (days <= 0 || (b.lte(0) && p.lte(0))) return p;
  return mode === "COMPOUND"
    ? b
        .plus(p)
        .mul(r.plus(1).pow(new Decimal(days).div(30)))
        .minus(b)
    : p.plus(b.mul(r).mul(days).div(30));
}
export function assess(
  amount: string,
  dueDate: string,
  terms: Pick<LoanTerms, "penaltyRate" | "penaltyMode" | "graceDays">,
  events: LedgerEvent[],
  asOf: string,
) {
  let base = new Decimal(amount),
    penalty = new Decimal(0),
    cursor = addDays(dueDate, terms.graceDays);
  let paidBase = new Decimal(0),
    paidPenalty = new Decimal(0),
    creditedBase = new Decimal(0),
    effectiveDueDate = dueDate;
  for (const e of [...events].sort(
    (a, b) =>
      a.paidOn.localeCompare(b.paidOn) ||
      (a.createdAt ?? "").localeCompare(b.createdAt ?? ""),
  )) {
    if (e.paidOn > asOf) continue;
    const days = Math.max(0, dayDiff(e.paidOn, cursor));
    penalty = penaltyFor(
      base,
      penalty,
      days,
      terms.penaltyRate,
      terms.penaltyMode,
    );
    cursor = e.paidOn > cursor ? e.paidOn : cursor;
    if (e.newDueDate) {
      effectiveDueDate = e.newDueDate;
      const start = addDays(e.newDueDate, terms.graceDays);
      cursor = start > e.paidOn ? start : e.paidOn;
    }
    penalty = Decimal.max(0, penalty.plus(e.adjustment ?? 0).minus(e.penalty));
    base = Decimal.max(0, base.minus(e.base).minus(e.credit ?? 0));
    creditedBase = creditedBase.plus(e.credit ?? 0);
    paidBase = paidBase.plus(e.base);
    paidPenalty = paidPenalty.plus(e.penalty);
  }
  penalty = penaltyFor(
    base,
    penalty,
    Math.max(0, dayDiff(asOf, cursor)),
    terms.penaltyRate,
    terms.penaltyMode,
  ).round();
  const remaining = base.plus(penalty);
  return {
    base: base.toFixed(0),
    penalty: penalty.toFixed(0),
    remaining: remaining.toFixed(0),
    paidBase: paidBase.toFixed(0),
    paidPenalty: paidPenalty.toFixed(0),
    creditedBase: creditedBase.toFixed(0),
    effectiveDueDate,
    lateDays: remaining.gt(0)
      ? Math.max(0, dayDiff(asOf, addDays(effectiveDueDate, terms.graceDays)))
      : 0,
  };
}
export const money = (v: Decimal.Value) =>
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 }).format(
    BigInt(new Decimal(v).toFixed(0)),
  );

export { withSmsOptOut, smsSendingWindow } from "./sms";

export { ARREARS_LIMITS, daysPastDue, categoryByDays, categoryTone, installmentCategory } from "./arrears";
