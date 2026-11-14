import { useEffect, useState } from "react";
import { Check, FilePenLine, Printer } from "lucide-react";
import {
  Decimal,
  addJalaliMonths,
  fromJalali,
  toJalali,
  today,
} from "@mehran/domain";
import { useApp } from "./state";
import { api, fa, methods, money, paymentMethods } from "./lib";
import { Button, DateField, Field, Modal, Select, Table, TextArea } from "./ui";
import type { Loan, Payment } from "./types";
export function FinancialForm({
  loan,
  kind,
}: {
  loan: Loan;
  kind: "waiver" | "settlement";
}) {
  const { data, run, close, busy } = useApp();
  const s = data.settings,
    isWaiver = kind === "waiver",
    ids = loan.installments
      .filter((i) => Number(i.penalty) > 0)
      .map((i) => i.id);
  const [effectiveOn, setDate] = useState(toJalali(today())),
    [amount, setAmount] = useState(() =>
      new Decimal(loan.penalty)
        .mul(s.waiverMaxPercent)
        .div(100)
        .floor()
        .toFixed(0),
    ),
    [reason, setReason] = useState(""),
    [method, setMethod] = useState("BANK_TRANSFER"),
    [reference, setReference] = useState(""),
    [quote, setQuote] = useState<any>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [key] = useState(() => crypto.randomUUID());
  const required = isWaiver
    ? s.waiverApprovalRequired
    : s.settlementApprovalRequired;
  useEffect(() => {
    let active = true;
    setLoading(true);
    try {
      void api(
        `/loans/${loan.id}/${isWaiver ? "waiver-quote" : "settlement-quote"}`,
        {
          effectiveOn: fromJalali(effectiveOn),
          ...(isWaiver ? { amount, installmentIds: ids } : {}),
        },
      )
        .then((q) => {
          if (active) {
            setQuote(q);
            setError("");
          }
        })
        .catch((e) => {
          if (active) {
            setQuote(null);
            setError(e.message);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } catch (e) {
      setError((e as Error).message);
      setQuote(null);
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [effectiveOn, amount, kind]);
  return (
    <Modal
      title={isWaiver ? "بخشودگی مستقل دیرکرد" : "تسویه زودتر از موعد"}
      onClose={close}
    >
      <div className="notice blue">
        {loan.member.fullName} · وام {fa(loan.externalId ?? loan.number)}
        <br />
        {required
          ? "پس از تأیید مدیر، سند مالی اعمال می‌شود."
          : "ثبت مستقیم سند توسط مدیر انجام می‌شود."}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () =>
              api(`/loans/${loan.id}/${isWaiver ? "waivers" : "settlements"}`, {
                effectiveOn: fromJalali(effectiveOn),
                reason,
                idempotencyKey: key,
                ...(isWaiver
                  ? { amount, installmentIds: ids }
                  : { token: quote?.token, method, reference }),
              }),
            required
              ? "درخواست برای بررسی به کارتابل ارسال شد"
              : "سند مالی ثبت شد",
          );
        }}
      >
        <DateField label="تاریخ سند" value={effectiveOn} onChange={setDate} />
        {isWaiver && (
          <Field
            label="مبلغ بخشودگی (ریال)"
            value={amount}
            onChange={setAmount}
            type="money"
            required
            hint={`سقف تنظیم‌شده: ${fa(s.waiverMaxPercent)} درصد دیرکرد باقی‌مانده`}
          />
        )}
        <div className="payment-summary">
          {isWaiver ? (
            <>
              <div>
                <span>دیرکرد باقی‌مانده</span>
                <b>{money(loan.penalty)} ریال</b>
              </div>
              <div className="total">
                <span>مبلغ بخشودگی</span>
                <strong>{money(quote?.amount ?? 0)} ریال</strong>
              </div>
            </>
          ) : (
            <>
              <div>
                <span>مانده با دیرکرد</span>
                <b>{money(quote?.gross ?? 0)} ریال</b>
              </div>
              <div>
                <span>
                  تخفیف سود اقساط آینده ({fa(s.settlementRebatePercent)}٪)
                </span>
                <b>{money(quote?.interestRebate ?? 0)} ریال</b>
              </div>
              <div>
                <span>
                  بخشودگی دیرکرد ({fa(s.settlementPenaltyWaiverPercent)}٪)
                </span>
                <b>{money(quote?.penaltyWaiver ?? 0)} ریال</b>
              </div>
              <div className="total">
                <span>مبلغ دریافت برای تسویه</span>
                <strong>
                  {loading
                    ? "در حال محاسبه…"
                    : money(quote?.amount ?? 0) + " ریال"}
                </strong>
              </div>
            </>
          )}
        </div>
        {!isWaiver && (
          <>
            <div className="form-grid">
              <Select
                label="نوع دریافت تسویه"
                value={method}
                onChange={setMethod}
                options={paymentMethods}
              />
              <Field
                label="شماره پیگیری تسویه"
                value={reference}
                onChange={setReference}
              />
            </div>
            <p className="help-text">
              تخفیف بر سود پرداخت‌نشده اقساط با سررسید بعد از تاریخ تسویه اعمال
              می‌شود. سند تخفیف و رسید دریافت جداگانه نگهداری می‌شوند.
            </p>
          </>
        )}
        <TextArea
          label="علت و شرح سند"
          value={reason}
          onChange={setReason}
          required
        />
        {error && (
          <div role="alert" className="notice danger">
            {error}
          </div>
        )}
        <div className="form-actions">
          <Button
            type="submit"
            tone="primary"
            disabled={
              busy ||
              loading ||
              !quote ||
              (!required && data.user.role !== "ADMIN")
            }
          >
            {required ? "ارسال برای تأیید" : "ثبت سند"}
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
export function RescheduleForm({ loan }: { loan: Loan }) {
  const { run, close, busy } = useApp();
  const unpaid = loan.installments.filter((i) => i.remaining !== "0");
  const [first, setFirst] = useState(unpaid[0]?.id ?? ""),
    [newDate, setDate] = useState(toJalali(addJalaliMonths(today(), 1))),
    [following, setFollowing] = useState(true),
    [reason, setReason] = useState("");
  const start = unpaid.find((i) => i.id === first);
  let changes: any[] = [];
  try {
    if (start)
      changes = unpaid
        .filter((i) => i.id === first || (following && i.index > start.index))
        .map((i) => ({
          id: i.id,
          index: i.index,
          from: i.dueDate,
          dueDate: addJalaliMonths(fromJalali(newDate), i.index - start.index),
        }));
  } catch {}
  return (
    <Modal title="جابه‌جایی مستند سررسید" wide onClose={close}>
      <div className="notice warning">
        مبلغ و تاریخ اصلی قسط بازنویسی نمی‌شود. دیرکرد محقق‌شده تا امروز باقی
        می‌ماند و تغییر با سند جدید ثبت می‌شود.
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () =>
              api("/loans/" + loan.id + "/reschedule", {
                changes: changes.map((c) => ({ id: c.id, dueDate: c.dueDate })),
                reason,
              }),
            "سند تغییر سررسید ثبت شد",
          );
        }}
      >
        <div className="form-grid">
          <Select
            label="شروع از قسط"
            value={first}
            onChange={setFirst}
            options={Object.fromEntries(
              unpaid.map((i) => [
                i.id,
                `قسط ${fa(i.index)} — ${fa(toJalali(i.dueDate))}`,
              ]),
            )}
          />
          <DateField
            label="سررسید جدید قسط انتخابی"
            value={newDate}
            onChange={setDate}
          />
        </div>
        <label className="check-field">
          <input
            type="checkbox"
            checked={following}
            onChange={(e) => setFollowing(e.target.checked)}
          />
          اقساط پرداخت‌نشده بعدی هم با فاصله ماهانه جابه‌جا شوند
        </label>
        <TextArea
          label="علت تغییر سررسید"
          value={reason}
          onChange={setReason}
          required
        />
        <Table headers={["قسط", "سررسید قبلی", "سررسید جدید"]}>
          {changes.map((c) => (
            <tr key={c.id}>
              <td>{fa(c.index)}</td>
              <td>{fa(toJalali(c.from))}</td>
              <td>{fa(toJalali(c.dueDate))}</td>
            </tr>
          ))}
        </Table>
        <div className="form-actions">
          <Button
            tone="primary"
            type="submit"
            disabled={busy || !changes.length}
          >
            ثبت سند جابه‌جایی
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
export function AmendmentForm({ loan }: { loan: Loan }) {
  const { data, run, close, busy } = useApp();
  const [form, set] = useState({
    principal: loan.principal,
    annualRate: loan.annualRate,
    interestMethod:
      loan.interestMethod === "CUSTOM" ? "ANNUITY" : loan.interestMethod,
    count: String(loan.count),
    firstDue: toJalali(loan.firstDue),
    issuedOn: toJalali(loan.issuedOn ?? loan.createdAt),
    penaltyRate: loan.penaltyRate,
    penaltyMode: loan.penaltyMode,
    graceDays: String(loan.graceDays),
    notes: loan.notes,
    reason: "",
  });
  const [preview, setPreview] = useState<any>(null),
    [error, setError] = useState("");
  const update = (k: string, v: string) => {
    set({ ...form, [k]: v });
    setPreview(null);
  };
  const blocked =
    loan.payments.some((p) => !p.voidedAt) ||
    loan.adjustments.some((a) => !a.voidedAt);
  const payload = () => ({
    ...form,
    firstDue: fromJalali(form.firstDue),
    issuedOn: fromJalali(form.issuedOn),
  });
  return (
    <Modal
      title={"اصلاح مالی وام — نسخه " + fa(loan.revision + 1)}
      wide
      onClose={close}
    >
      <div className={"notice " + (blocked ? "warning" : "blue")}>
        {blocked
          ? "وام دارای دریافت یا سند مالی فعال است. برای حفظ سابقه، شرایط مالی بازنویسی نمی‌شود؛ از جابه‌جایی سررسید استفاده کنید یا ابتدا اسناد مربوط را با تأیید مدیر برگشت دهید."
          : "جدول قبلی نگهداری می‌شود و نسخه جدید همراه با علت اصلاح سند خواهد شد."}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            setPreview(
              await api("/loans/" + loan.id + "/amend-preview", payload()),
            );
            setError("");
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <div className="form-grid three">
          <Field
            label="اصل مبلغ جدید (ریال)"
            type="money"
            value={form.principal}
            onChange={(v) => update("principal", v)}
            required
          />
          <Select
            label="روش سود جدید"
            value={form.interestMethod}
            onChange={(v) => update("interestMethod", v)}
            options={methods}
          />
          <Field
            label="نرخ سود سالانه جدید"
            type="number"
            value={form.annualRate}
            onChange={(v) => update("annualRate", v)}
          />
          <Field
            label="تعداد اقساط جدید"
            type="number"
            value={form.count}
            onChange={(v) => update("count", v)}
          />
          <DateField
            label="اولین سررسید جدید"
            value={form.firstDue}
            onChange={(v) => update("firstDue", v)}
          />
          <DateField
            label="تاریخ صدور"
            value={form.issuedOn}
            onChange={(v) => update("issuedOn", v)}
          />
        </div>
        <TextArea
          label="توضیحات وام"
          value={form.notes}
          onChange={(v) => update("notes", v)}
        />
        <TextArea
          label="علت اصلاح مالی"
          value={form.reason}
          onChange={(v) => update("reason", v)}
          required
        />
        {error && <div className="notice danger">{error}</div>}
        <div className="form-actions">
          <Button type="submit" disabled={blocked || busy}>
            پیش‌نمایش اصلاح
          </Button>
          {preview && (
            <Button
              tone="primary"
              onClick={() =>
                void run(
                  () => api("/loans/" + loan.id + "/amend", payload()),
                  "نسخه جدید و سند اصلاح وام ثبت شد",
                )
              }
              disabled={busy}
            >
              تأیید و ثبت نسخه جدید
            </Button>
          )}
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
      {preview && (
        <div className="record-space">
          <p>
            جمع اقساط جدید:{" "}
            {money(
              preview.rows.reduce(
                (s: Decimal, r: any) => s.plus(r.amount),
                new Decimal(0),
              ),
            )}{" "}
            ریال
          </p>
          <Table headers={["قسط", "سررسید", "مبلغ (ریال)"]}>
            {preview.rows.map((r: any) => (
              <tr key={r.index}>
                <td>{fa(r.index)}</td>
                <td>{fa(toJalali(r.dueDate))}</td>
                <td>{money(r.amount)}</td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </Modal>
  );
}
export function LoanNotesForm({ loan }: { loan: Loan }) {
  const { close, run, busy } = useApp();
  const [notes, setNotes] = useState(loan.notes),
    [reason, setReason] = useState("");
  return (
    <Modal title="اصلاح توضیحات وام" onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () =>
              api("/loans/" + loan.id + "/notes", { notes, reason }, "PATCH"),
            "سند اصلاح توضیحات ثبت شد",
          );
        }}
      >
        <TextArea label="توضیحات وام" value={notes} onChange={setNotes} />
        <TextArea
          label="علت اصلاح"
          value={reason}
          onChange={setReason}
          required
        />
        <div className="form-actions">
          <Button tone="primary" type="submit" disabled={busy}>
            ثبت سند اصلاح
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function PaymentMetadataForm({ payment }: { payment: Payment }) {
  const { close, run, busy } = useApp();
  const [form, set] = useState({
    method: payment.method,
    reference: payment.reference,
    note: payment.note,
    reason: "",
  });
  return (
    <Modal title={"اصلاح مشخصات رسید " + fa(payment.receipt)} onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () => api("/payments/" + payment.id + "/metadata", form, "PATCH"),
            "سند اصلاح مشخصات دریافت ثبت شد",
          );
        }}
      >
        <Select
          label="نوع دریافت"
          value={form.method}
          onChange={(v) => set({ ...form, method: v })}
          options={paymentMethods}
        />
        <Field
          label="شماره پیگیری"
          value={form.reference}
          onChange={(v) => set({ ...form, reference: v })}
        />
        <TextArea
          label="توضیحات دریافت"
          value={form.note}
          onChange={(v) => set({ ...form, note: v })}
        />
        <TextArea
          label="علت اصلاح مشخصات دریافت"
          value={form.reason}
          onChange={(v) => set({ ...form, reason: v })}
          required
        />
        <div className="form-actions">
          <Button tone="primary" type="submit" disabled={busy}>
            ثبت سند اصلاح
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function ReverseAdjustment({
  id,
  settlement = false,
}: {
  id: string;
  settlement?: boolean;
}) {
  const { close, run, busy } = useApp();
  const [reason, setReason] = useState("");
  return (
    <Modal
      title={settlement ? "برگشت تسویه بدون دریافت" : "سند برگشت بخشودگی"}
      onClose={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () =>
              api(
                (settlement ? "/settlements/" : "/adjustments/") +
                  id +
                  "/reverse",
                { reason },
              ),
            "سند برگشت ثبت شد",
          );
        }}
      >
        <TextArea
          label="علت برگشت سند"
          value={reason}
          onChange={setReason}
          required
        />
        <div className="form-actions">
          <Button type="submit" disabled={busy}>
            ثبت سند برگشت
          </Button>
        </div>
      </form>
    </Modal>
  );
}
