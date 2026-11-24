import { digits, money, toJalali } from "@mehran/domain";
export { money, toJalali };
export const fa = (v: string | number) =>
  String(v).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
export const raw = (v: string) => digits(v).replace(/[,٬\s]/g, "");
export const methods: Record<string, string> = {
  ANNUITY: "اقساط مساوی با سود مانده کاهشی",
  FLAT: "سود ثابت بر اصل مبلغ",
  ZERO: "بدون سود",
};
export const paymentMethods: Record<string, string> = {
  CASH: "نقدی",
  CARD_TRANSFER: "کارت‌به‌کارت",
  BANK_TRANSFER: "انتقال بانکی",
  POS: "کارتخوان",
  OTHER: "سایر",
};
export const documentLabels: Record<string, string> = {
  MEMBER_CREATED: "ثبت فرد",
  MEMBER_UPDATED: "اصلاح مشخصات فرد",
  LOAN_CREATED: "ثبت وام",
  LOAN_BASELINE: "ثبت سابقه اولیه وام",
  LOAN_ARCHIVED: "بایگانی وام",
  MEMBER_ARCHIVED: "بایگانی فرد",
  LOAN_AMENDED: "اصلاح مالی وام",
  LOAN_NOTES_CORRECTED: "اصلاح توضیحات وام",
  DUE_DATES_CHANGED: "جابه‌جایی سررسید",
  PAYMENT_CREATED: "ثبت دریافت",
  PAYMENT_VOIDED: "برگشت دریافت",
  PAYMENT_METADATA_CORRECTED: "اصلاح مشخصات دریافت",
  PENALTY_WAIVED: "بخشودگی دیرکرد",
  ADJUSTMENT_REVERSED: "برگشت بخشودگی",
  LOAN_SETTLED_EARLY: "تسویه زودهنگام",
  SETTLEMENT_REVERSED: "برگشت تسویه",
  REQUEST_CREATED: "ثبت درخواست",
  REQUEST_APPROVED: "تأیید درخواست",
  REQUEST_REJECTED: "رد درخواست",
  SETTINGS_UPDATED: "اصلاح تنظیمات",
  FOLLOWUP_CREATED: "ثبت پیگیری وصول",
  FOLLOWUP_CORRECTED: "اصلاح پیگیری وصول",
  ATTACHMENT_UPLOADED: "ثبت مدرک",
  ATTACHMENT_FAILED: "تلاش ناموفق بارگذاری",
  ATTACHMENT_ARCHIVED: "بایگانی مدرک",
  IMPORT_UPLOADED: "ثبت فایل ورودی",
  IMPORT_PREVIEWED: "پیش‌نمایش ورود",
  IMPORT_COMMITTED: "اعمال ورود اطلاعات",
  SMS_DIRECT_REQUESTED: "درخواست پیامک مستقیم",
  SMS_DELIVERY_UPDATED: "به‌روزرسانی وضعیت تحویل پیامک",
  SMS_QUEUED: "پیامک در صف",
  SMS_SENT: "پذیرش پیامک توسط سرویس",
  SMS_SIMULATED: "پیامک آزمایشی بدون ارسال",
  SMS_FAILED: "ارسال پیامک ناموفق",
  SMS_UNKNOWN: "نتیجه پیامک نامشخص",
  SMS_CANCELLED: "لغو پیام در صف",
  SMS_HELD: "توقف پیام برای بررسی",
  SMS_SKIPPED: "رفع نیاز به ارسال پیام",
  SMS_RETRY: "ثبت تلاش مجدد پیامک",
  MEMBER_RESTORED: "بازیابی فرد از بایگانی",
  LOAN_RESTORED: "بازیابی وام از بایگانی",
  USER_CREATED: "ایجاد کاربر",
  USER_STATUS_CHANGED: "تغییر وضعیت کاربر",
  PASSWORD_CHANGED: "تغییر رمز",
};
export async function upload<T = any>(
  path: string,
  form: FormData,
): Promise<T> {
  const r = await fetch("/api" + path, {
    method: "POST",
    body: form,
    credentials: "same-origin",
  });
  const b = await r.json();
  if (!r.ok) throw new Error(b.error ?? "ارسال فایل ناموفق بود");
  return b;
}
export const penalties: Record<string, string> = {
  SIMPLE: "ساده؛ روزشمار بر مانده قسط",
  COMPOUND: "مرکب؛ ارزش آتی مانده بدهی",
};
export async function api<T = any>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  const r = await fetch("/api" + path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r
    .json()
    .catch(() => ({ error: "پاسخ سرور قابل خواندن نیست" }));
  if (!r.ok) throw new Error(data.error ?? "ارتباط با سرور برقرار نشد");
  return data;
}
export function download(
  name: string,
  content: string,
  type = "text/csv;charset=utf-8",
) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function csv(name: string, headers: string[], rows: unknown[][]) {
  const escape = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  download(
    name,
    "\uFEFF" +
      [headers, ...rows].map((r) => r.map(escape).join(",")).join("\r\n"),
  );
}
