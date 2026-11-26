import { Attachments, Documents } from "./Records";
import { MemberReportButton } from "./MemberReport";
import {
  FinancialForm,
  RescheduleForm,
  AmendmentForm,
  LoanNotesForm,
  PaymentMetadataForm,
  ReverseAdjustment,
} from "./Financial";
import { FollowUps, FollowUpForm, ReminderForm } from "./Collections";
import { ImportWizard } from "./Imports";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  ClipboardList,
  CreditCard,
  Download,
  FileText,
  Info,
  Plus,
  Printer,
  Search,
  Trash2,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import {
  Decimal,
  daysPastDue,
  installmentCategory,
  categoryByDays,
  categoryTone,
  digits,
  fromJalali,
  today,
  toJalali,
  dayDiff,
  addDays,
  addJalaliMonths,
} from "@mehran/domain";
import { useApp } from "./state";
import { paymentMethods, api, csv, fa, methods, money, penalties } from "./lib";
import {
  Badge,
  Button,
  DateField,
  Empty,
  Field,
  Modal,
  SearchBox,
  Select,
  Table,
  TextArea,
} from "./ui";
import { RequestForm } from "./Members";
import type { Installment, Loan, Payment, Quote } from "./types";

export const category = (row: Installment) => installmentCategory(row);
const loanCategory = (loan: Loan) =>
  loan.status === "SETTLED"
    ? "تسویه‌شده"
    : categoryByDays(
        Math.max(
          0,
          ...loan.installments
            .filter((row) => row.remaining !== "0")
            .map((row) => daysPastDue(row.dueDate)),
        ),
      );
export function PaymentForm({ loan, ids }: { loan: Loan; ids: string[] }) {
  const { data, close, run, busy, modal } = useApp();
  const [paidOn, setDate] = useState(toJalali(today())),
    [amount, setAmount] = useState(""),
    [reference, setRef] = useState(""),
    [note, setNote] = useState(""),
    [method, setMethod] = useState("BANK_TRANSFER"),
    [override, setOverride] = useState(""),
    [quote, setQuote] = useState<Quote | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const [key] = useState(() => crypto.randomUUID());
  const [autoAmount, setAuto] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    try {
      const paid = fromJalali(paidOn);
      void api<Quote>("/payments/quote", {
        loanId: loan.id,
        installmentIds: ids,
        paidOn: paid,
        ...(override !== "" ? { overrideDays: Number(override) } : {}),
      })
        .then((q) => {
          if (active) {
            setQuote(q);
            setError("");
            if (autoAmount) setAmount(q.total);
          }
        })
        .catch((e) => {
          if (active) {
            setError(e.message);
            setQuote(null);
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
  }, [paidOn, override, loan.id, ids.join(","), autoAmount]);
  const submit = async () => {
    const ok = await run(
      () =>
        api("/payments", {
          loanId: loan.id,
          installmentIds: ids,
          paidOn: fromJalali(paidOn),
          amount,
          reference,
          method,
          note,
          idempotencyKey: key,
          ...(override !== "" ? { overrideDays: Number(override) } : {}),
        }),
      "پرداخت ثبت شد",
      true,
    );
    return ok;
  };
  return (
    <Modal title="ثبت پرداخت قسط" onClose={close}>
      <div className="payment-person">
        <span className="avatar">{loan.member.fullName[0]}</span>
        <div>
          <b>{loan.member.fullName}</b>
          <small>
            وام {fa(loan.externalId ?? loan.number)} · اقساط{" "}
            {ids
              .map((id) =>
                fa(loan.installments.find((i) => i.id === id)?.index ?? ""),
              )
              .join("، ")}
          </small>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="form-grid">
          <DateField label="تاریخ پرداخت" value={paidOn} onChange={setDate} />
          <Field
            label="روزهای تأخیر"
            value={override || quote?.rows[0]?.lateDays || 0}
            onChange={(v) => setOverride(v)}
            type="number"
            min={0}
            max={36500}
            disabled={!data.settings.allowPenaltyOverride || ids.length !== 1}
            hint={
              data.settings.allowPenaltyOverride && ids.length === 1
                ? "تغییر دستی با ثبت علت مجاز است"
                : "محاسبه خودکار بر اساس سررسید و مهلت"
            }
          />
        </div>
        {error ? (
          <div role="alert" className="notice danger">
            {error}
          </div>
        ) : (
          <div className="payment-summary">
            <div>
              <span>مانده اقساط انتخاب‌شده</span>
              <b>
                {money(
                  quote?.rows.reduce((s, i) => s + Number(i.base), 0) ?? 0,
                )}{" "}
                ریال
              </b>
            </div>
            <div>
              <span>دیرکرد تا تاریخ پرداخت</span>
              <b className="danger-text">
                {money(
                  quote?.rows.reduce((s, i) => s + Number(i.penalty), 0) ?? 0,
                )}{" "}
                ریال
              </b>
            </div>
            <div className="total">
              <span>جمع قابل پرداخت</span>
              <strong>
                {loading
                  ? "در حال محاسبه…"
                  : money(quote?.total ?? 0) + " ریال"}
              </strong>
            </div>
          </div>
        )}
        <Field
          label="مبلغ دریافتی (ریال)"
          value={amount}
          onChange={(v) => {
            setAuto(false);
            setAmount(v);
          }}
          type="money"
          required
          hint={
            amount && Number(amount) > 0
              ? `${money(Number(amount) / 10)} تومان`
              : undefined
          }
        />
        <Select
          label="نوع دریافت"
          value={method}
          onChange={setMethod}
          options={paymentMethods}
        />
        <Field
          label="شماره پیگیری / رسید بانکی"
          value={reference}
          onChange={setRef}
        />
        <TextArea
          label={
            override !== ""
              ? "علت تغییر روز تأخیر و توضیحات"
              : "توضیحات دریافت (اختیاری)"
          }
          value={note}
          onChange={setNote}
          required={override !== ""}
        />
        <p className="help-text">
          اگر مبلغ کامل دریافت نشود، مانده قسط باز می‌ماند. ترتیب تخصیص:{" "}
          {data.settings.penaltyFirst
            ? "ابتدا دیرکرد، سپس مانده قسط"
            : "ابتدا مانده قسط، سپس دیرکرد"}
          .
        </p>
        <div className="form-actions">
          <Button
            tone="success"
            type="submit"
            disabled={busy || loading || !quote || !amount}
          >
            <Check size={18} />
            ثبت پرداخت
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
export function Receipt({ loan, payment }: { loan: Loan; payment: Payment }) {
  const { data } = useApp();
  const rows = [...loan.installments, ...loan.historicalInstallments];
  const dueAtReceipt = (id: string) => {
    const row = rows.find((i) => i.id === id);
    const changes = loan.dueChanges
      .filter(
        (c: any) =>
          c.installmentId === id &&
          c.effectiveOn.slice(0, 10) <= payment.paidOn &&
          c.createdAt <= payment.createdAt,
      )
      .sort((a: any, b: any) => a.createdAt.localeCompare(b.createdAt));
    return changes.at(-1)?.toDate ?? row?.originalDueDate ?? row?.dueDate;
  };
  return (
    <div className="print-document">
      <div className="document-heading">
        <div>
          <p>{data.settings.organization}</p>
          <h1>رسید دریافت وجه</h1>
        </div>
        <div>
          <b>شماره رسید: {fa(payment.receipt)}</b>
          <p>تاریخ: {fa(toJalali(payment.paidOn))}</p>
        </div>
      </div>
      {payment.voidedAt && (
        <div className="notice danger">این دریافت لغو شده است.</div>
      )}
      <div className="document-meta">
        <p>
          دریافت از: <b>{loan.member.fullName}</b>
        </p>
        <p>وام شماره: {fa(loan.externalId ?? loan.number)}</p>
        <p>
          مبلغ دریافتی: <b>{money(payment.amount)} ریال</b>
        </p>
        <p>
          شماره پیگیری: {payment.reference ? fa(payment.reference) : "ثبت نشده"}
        </p>
        <p>ثبت‌کننده: {payment.user.name}</p>
      </div>
      <Table headers={["قسط", "سررسید", "بابت اصل و سود", "بابت دیرکرد"]}>
        {payment.allocations.map((a) => (
          <tr key={a.id}>
            <td>
              {fa(rows.find((i) => i.id === a.installmentId)?.index ?? "")}
            </td>
            <td>
              {dueAtReceipt(a.installmentId)
                ? fa(toJalali(dueAtReceipt(a.installmentId)))
                : "—"}
            </td>
            <td>{money(a.base)}</td>
            <td>{money(a.penalty)}</td>
          </tr>
        ))}
      </Table>
      <p>نوع دریافت: {paymentMethods[payment.method] ?? payment.method}</p>
      {payment.note && <p>توضیحات: {payment.note}</p>}
      <p className="receipt-note">{data.settings.receiptNote}</p>
      <div className="signature">محل مهر و امضا</div>
    </div>
  );
}
export function ReceiptModal({
  loan,
  payment,
}: {
  loan: Loan;
  payment: Payment;
}) {
  const { close, print } = useApp();
  return (
    <Modal title="رسید پرداخت" wide onClose={close}>
      <Receipt loan={loan} payment={payment} />
      <div className="record-space">
        <Attachments entityType="PAYMENT" entityId={payment.id} />
      </div>
      <div className="form-actions">
        <Button
          tone="primary"
          onClick={() => print(<Receipt loan={loan} payment={payment} />)}
        >
          <Printer size={18} />
          چاپ رسید / ذخیره PDF
        </Button>
        <Button onClick={close}>بستن</Button>
      </div>
    </Modal>
  );
}
export function BookPrint({ loan }: { loan: Loan }) {
  const { data } = useApp();
  return (
    <div className="print-document">
      <div className="document-heading">
        <div>
          <p>{data.settings.organization}</p>
          <h1>دفترچه اقساط</h1>
        </div>
        <b>وام شماره {fa(loan.externalId ?? loan.number)}</b>
      </div>
      <p>
        وام‌گیرنده: {loan.member.fullName} · اصل مبلغ: {money(loan.principal)}{" "}
        ریال · جمع اقساط: {money(loan.total)} ریال
      </p>
      <p>
        مانده با دیرکرد تا {fa(toJalali(today()))}: {money(loan.remaining)} ریال
      </p>
      <Table
        headers={[
          "ردیف",
          "سررسید",
          "مبلغ قسط",
          "دریافتی بابت قسط",
          "مانده قسط",
          "دیرکرد جاری",
        ]}
      >
        {loan.installments.map((i) => (
          <tr key={i.id}>
            <td>{fa(i.index)}</td>
            <td>{fa(toJalali(i.dueDate))}</td>
            <td>{money(i.amount)}</td>
            <td>{money(i.paidBase)}</td>
            <td>{money(i.base)}</td>
            <td>{money(i.penalty)}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
export function LoanBook({ loan }: { loan: Loan }) {
  const { data, go, modal, print } = useApp();
  const [selected, setSelected] = useState<string[]>([]),
    [tab, setTab] = useState("schedule");
  const paymentOrder = [...loan.installments].sort((a, b) =>
    Number(a.remaining === "0") - Number(b.remaining === "0") ||
    a.dueDate.localeCompare(b.dueDate) || a.index - b.index,
  );
  const unpaid = paymentOrder.filter((i) => i.remaining !== "0");
  const toggle = (id: string) =>
    setSelected(
      selected.includes(id)
        ? selected.filter((v) => v !== id)
        : [...selected, id],
    );
  useEffect(() => setSelected([]), [loan.id, loan.paid, loan.paidPenalty]);
  const exportBook = () =>
    csv(
      `loan-${loan.number}.csv`,
      ["قسط", "سررسید", "مبلغ", "مانده قسط", "دیرکرد", "جمع مانده"],
      paymentOrder.map((i) => [
        i.index,
        toJalali(i.dueDate),
        i.amount,
        i.base,
        i.penalty,
        i.remaining,
      ]),
    );
  return (
    <>
      <div className="section-heading">
        <div>
          <button className="back-link" onClick={() => go("loans")}>
            <ArrowRight size={16} />
            بازگشت به فهرست وام‌ها
          </button>
          <h2>دفترچه اقساط وام {fa(loan.externalId ?? loan.number)}</h2>
        </div>
        <Badge tone={loan.status === "SETTLED" ? "success" : "blue"}>
          {loan.status === "SETTLED" ? "تسویه‌شده" : "در حال بازپرداخت"}
        </Badge>
      </div>
      <div className="panel">
        <div className="book-member">
          <div className="payment-person">
            <span className="avatar">{loan.member.fullName[0]}</span>
            <div>
              <h3>{loan.member.fullName}</h3>
              <small>
                {fa(loan.member.phone)} · کد ملی{" "}
                {loan.member.nationalId ? fa(loan.member.nationalId) : "—"}
              </small>
            </div>
          </div>
          <div className="row-actions">
            <Button
              onClick={() =>
                modal(
                  <Modal title="مشخصات وام" onClose={() => modal(null)}>
                    <dl className="detail-list">
                      <dt>روش محاسبه</dt>
                      <dd>
                        {loan.interestMethod === "CUSTOM"
                          ? "جدول اختصاصی واردشده"
                          : methods[loan.interestMethod]}
                      </dd>
                      <dt>نرخ سود سالانه</dt>
                      <dd>{fa(loan.annualRate)}٪</dd>
                      <dt>دیرکرد ماهانه</dt>
                      <dd>
                        {fa(loan.penaltyRate)}٪ · {penalties[loan.penaltyMode]}
                      </dd>
                      <dt>مهلت بدون جریمه</dt>
                      <dd>{fa(loan.graceDays)} روز</dd>
                      <dt>توضیحات</dt>
                      <dd>{loan.notes || "—"}</dd>
                    </dl>
                  </Modal>,
                )
              }
            >
              <Info size={16} />
              مشخصات وام
            </Button>
            <Button
              onClick={() =>
                modal(
                  <RequestForm
                    kind="DELETE_LOAN"
                    targetId={loan.id}
                    label={`وام ${fa(loan.externalId ?? loan.number)} — ${loan.member.fullName}`}
                  />,
                )
              }
              tone="danger-light"
            >
              <Trash2 size={16} />
              درخواست بایگانی
            </Button>
          </div>
        </div>
        <div className="book-summary">
          {[
            ["اصل مبلغ", loan.principal],
            ["جمع بازپرداخت", loan.total],
            ["دریافتی بابت اقساط", loan.paid],
            ["مانده با دیرکرد", loan.remaining],
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <b>
                {money(value)} <small>ریال</small>
              </b>
            </div>
          ))}
        </div>
        <div className="book-dates">
          <span>
            اولین سررسید فعلی: {fa(toJalali(loan.installments[0].dueDate))}
          </span>
          <span>
            آخرین سررسید: {fa(toJalali(loan.installments.at(-1)!.dueDate))}
          </span>
          <span>
            {fa(loan.count)} قسط ماهانه · نسخه {fa(loan.revision)}
          </span>
          {loan.externalId && (
            <span>شماره قبلی وام: {fa(loan.externalId)}</span>
          )}
          {loan.issuedOn && <span>صدور: {fa(toJalali(loan.issuedOn))}</span>}
        </div>
        {(loan.interestRebate !== "0" || loan.waivedPenalty !== "0") && (
          <div className="notice blue record-space">
            تخفیف سود ثبت‌شده: {money(loan.interestRebate)} ریال · دیرکرد
            بخشوده: {money(loan.waivedPenalty)} ریال
          </div>
        )}
        <div className="operation-actions">
          <Button
            disabled={
              loan.remaining === "0" ||
              !data.settings.waiverEnabled ||
              loan.penalty === "0"
            }
            onClick={() => modal(<FinancialForm loan={loan} kind="waiver" />)}
          >
            بخشودگی دیرکرد
          </Button>
          <Button
            disabled={
              loan.remaining === "0" || !data.settings.settlementEnabled
            }
            onClick={() =>
              modal(<FinancialForm loan={loan} kind="settlement" />)
            }
          >
            تسویه زودهنگام
          </Button>
          {data.user.role === "ADMIN" && (
            <>
              <Button
                disabled={loan.remaining === "0"}
                onClick={() => modal(<RescheduleForm loan={loan} />)}
              >
                جابه‌جایی سررسید
              </Button>
              <Button onClick={() => modal(<AmendmentForm loan={loan} />)}>
                اصلاح مالی وام
              </Button>
            </>
          )}
          <Button onClick={() => modal(<LoanNotesForm loan={loan} />)}>
            اصلاح توضیحات
          </Button>
          <Button onClick={() => modal(<FollowUpForm loan={loan} />)}>
            ثبت پیگیری
          </Button>
          <Button onClick={() => modal(<ReminderForm loan={loan} />)}>
            یادآوری پیامکی
          </Button>
        </div>
      </div>
      <div className="panel">
        <div className="toolbar">
          <div className="segmented">
            <button
              className={tab === "schedule" ? "active" : ""}
              onClick={() => setTab("schedule")}
            >
              جدول اقساط
            </button>
            <button
              className={tab === "payments" ? "active" : ""}
              onClick={() => setTab("payments")}
            >
              سوابق دریافت (
              {fa(loan.payments.filter((p) => !p.voidedAt).length)})
            </button>
            {[
              ["documents", "اسناد و نسخه‌ها"],
              ["attachments", "مدارک"],
              ["followups", "پیگیری وصول"],
              ["adjustments", "بخشودگی و تخفیف"],
            ].map(([id, label]) => (
              <button
                key={id}
                className={tab === id ? "active" : ""}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="row-actions">
            <MemberReportButton member={loan.member} />
            <Button onClick={exportBook}>
              <Download size={16} />
              خروجی CSV
            </Button>
            <Button onClick={() => print(<BookPrint loan={loan} />)}>
              <Printer size={16} />
              چاپ دفترچه
            </Button>
          </div>
        </div>
        {tab === "documents" ? (
          <>
            <Documents loanId={loan.id} />
            <div className="record-space">
              <h3>نسخه‌های جدول اقساط</h3>
              {loan.revisions.map((r: any) => (
                <details className="raw-details" key={r.id}>
                  <summary>
                    نسخه {fa(r.revision)} · {fa(toJalali(r.createdAt))} ·{" "}
                    {r.reason}
                  </summary>
                  <Table headers={["قسط", "سررسید", "مبلغ (ریال)"]}>
                    {(r.after?.rows ?? []).map((i: any) => (
                      <tr key={i.index}>
                        <td>{fa(i.index)}</td>
                        <td>{fa(toJalali(i.dueDate))}</td>
                        <td>{money(i.amount)}</td>
                      </tr>
                    ))}
                  </Table>
                </details>
              ))}
            </div>
          </>
        ) : tab === "attachments" ? (
          <Attachments entityType="LOAN" entityId={loan.id} />
        ) : tab === "followups" ? (
          <FollowUps loan={loan} />
        ) : tab === "adjustments" ? (
          <>
            <h3>اسناد بخشودگی و تخفیف</h3>
            {loan.settlements
              .filter((s: any) => !s.voidedAt && !s.paymentId)
              .map((s: any) => (
                <div className="notice blue" key={s.id}>
                  تسویه بدون دریافت وجه · {fa(toJalali(s.effectiveOn))}
                  {data.user.role === "ADMIN" && (
                    <Button
                      onClick={() =>
                        modal(<ReverseAdjustment id={s.id} settlement />)
                      }
                    >
                      برگشت تسویه بدون دریافت
                    </Button>
                  )}
                </div>
              ))}
            {loan.settlements.some((s: any) => !s.voidedAt && s.paymentId) && (
              <p className="help-text">
                برای برگشت تسویه دارای دریافت، از «سوابق دریافت» درخواست لغو
                رسید تسویه را ثبت کنید؛ تخفیف‌های آن نیز با سند برمی‌گردند.
              </p>
            )}
            {loan.adjustments.length ? (
              <Table
                headers={[
                  "تاریخ",
                  "نوع",
                  "مبلغ (ریال)",
                  "شرح",
                  "وضعیت",
                  "عملیات",
                ]}
              >
                {loan.adjustments.map((a: any) => (
                  <tr key={a.id}>
                    <td>{fa(toJalali(a.effectiveOn))}</td>
                    <td>
                      {a.kind === "PENALTY_WAIVER"
                        ? "بخشودگی دیرکرد"
                        : "تخفیف سود آینده"}
                    </td>
                    <td>{money(a.amount)}</td>
                    <td className="wrap-cell">{a.reason}</td>
                    <td>
                      <Badge tone={a.voidedAt ? "neutral" : "success"}>
                        {a.voidedAt ? "برگشت‌خورده" : "فعال"}
                      </Badge>
                    </td>
                    <td>
                      {!a.voidedAt &&
                        !a.settlementId &&
                        data.user.role === "ADMIN" && (
                          <Button
                            onClick={() =>
                              modal(<ReverseAdjustment id={a.id} />)
                            }
                          >
                            سند برگشت
                          </Button>
                        )}
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty>سندی ثبت نشده است.</Empty>
            )}
          </>
        ) : tab === "schedule" ? (
          <>
            <div className="selection-bar">
              <label>
                <input
                  type="checkbox"
                  checked={
                    unpaid.length > 0 && selected.length === unpaid.length
                  }
                  disabled={!unpaid.length}
                  onChange={() =>
                    setSelected(
                      selected.length === unpaid.length
                        ? []
                        : unpaid.map((i) => i.id),
                    )
                  }
                />
                انتخاب همه اقساط پرداخت‌نشده
              </label>
              {selected.length > 0 && (
                <Button
                  tone="primary"
                  onClick={() =>
                    modal(<PaymentForm loan={loan} ids={selected} />)
                  }
                >
                  <CreditCard size={16} />
                  پرداخت {fa(selected.length)} قسط انتخاب‌شده
                </Button>
              )}
            </div>
            <Table
              headers={[
                "انتخاب",
                "ردیف",
                "سررسید",
                "مبلغ قسط",
                "وضعیت",
                "دریافتی بابت قسط",
                "روز گذشته از سررسید",
                "روز مشمول جریمه",
                "دیرکرد باقی‌مانده",
                "عملیات",
              ]}
            >
              {paymentOrder.map((i) => (
                <tr
                  key={i.id}
                  className={
                    i.remaining === "0"
                      ? "paid-row"
                      : daysPastDue(i.dueDate) > 0
                        ? category(i) === "پس از سررسید"
                          ? "late-row"
                          : "late-row severe-row"
                        : ""
                  }
                >
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`انتخاب قسط ${i.index}`}
                      disabled={i.remaining === "0"}
                      checked={selected.includes(i.id)}
                      onChange={() => toggle(i.id)}
                    />
                  </td>
                  <td>{fa(i.index)}</td>
                  <td className="digits">{fa(toJalali(i.dueDate))}</td>
                  <td className="amount">{money(i.amount)}</td>
                  <td>
                    <Badge
                      tone={
                        i.status === "PAID"
                          ? "success"
                          : i.status === "PARTIAL"
                            ? "blue"
                            : daysPastDue(i.dueDate) > 0
                              ? categoryTone(category(i))
                              : "neutral"
                      }
                    >
                      {i.status === "PAID"
                        ? "پرداخت کامل"
                        : i.status === "PARTIAL"
                          ? "پرداخت ناقص"
                          : daysPastDue(i.dueDate) > 0
                            ? category(i)
                            : "در انتظار"}
                    </Badge>
                    {i.status === "PARTIAL" && daysPastDue(i.dueDate) > 0 && (
                      <Badge tone={categoryTone(category(i))}>{category(i)}</Badge>
                    )}
                  </td>
                  <td>{i.paidBase !== "0" ? money(i.paidBase) : "—"}</td>
                  <td>{fa(i.remaining === "0" ? 0 : daysPastDue(i.dueDate))}</td>
                  <td>{fa(i.lateDays)}</td>
                  <td>{i.penalty !== "0" ? money(i.penalty) : "—"}</td>
                  <td>
                    {i.remaining !== "0" ? (
                      <Button
                        tone="success small-button"
                        onClick={() =>
                          modal(<PaymentForm loan={loan} ids={[i.id]} />)
                        }
                      >
                        پرداخت
                      </Button>
                    ) : (
                      <span className="success-text">
                        <Check size={18} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          </>
        ) : loan.payments.length ? (
          <Table
            headers={[
              "رسید",
              "تاریخ پرداخت",
              "مبلغ (ریال)",
              "پیگیری",
              "نوع دریافت",
              "ثبت‌کننده",
              "وضعیت",
              "عملیات",
            ]}
          >
            {loan.payments.map((p) => (
              <tr key={p.id} className={p.voidedAt ? "void-row" : ""}>
                <td>{fa(p.receipt)}</td>
                <td className="digits">{fa(toJalali(p.paidOn))}</td>
                <td className="amount">{money(p.amount)}</td>
                <td>{p.reference ? fa(p.reference) : "—"}</td>
                <td>{paymentMethods[p.method] ?? p.method}</td>
                <td>{p.user.name}</td>
                <td>
                  <Badge tone={p.voidedAt ? "danger" : "success"}>
                    {p.voidedAt ? "لغوشده" : "ثبت‌شده"}
                  </Badge>
                </td>
                <td>
                  <div className="row-actions">
                    <Button
                      onClick={() =>
                        modal(<ReceiptModal loan={loan} payment={p} />)
                      }
                    >
                      <Printer size={15} />
                      رسید
                    </Button>
                    {!p.voidedAt && (
                      <Button
                        onClick={() =>
                          modal(<PaymentMetadataForm payment={p} />)
                        }
                      >
                        اصلاح مشخصات
                      </Button>
                    )}
                    {!p.voidedAt && (
                      <Button
                        tone="danger-light"
                        onClick={() =>
                          modal(
                            <RequestForm
                              kind="VOID_PAYMENT"
                              targetId={p.id}
                              label={`لغو رسید ${fa(p.receipt)}`}
                            />,
                          )
                        }
                      >
                        درخواست لغو
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>دریافتی برای این وام ثبت نشده است.</Empty>
        )}
      </div>
    </>
  );
}
export function NewLoan() {
  const { data, run, busy, go } = useApp();
  const s = data.settings;
  const [form, set] = useState({
    memberId: "",
    issuedOn: toJalali(today()),
    principal: "",
    annualRate: String(s.annualRate),
    interestMethod: s.interestMethod,
    count: String(s.defaultCount),
    firstDue: toJalali(addJalaliMonths(today(), 1)),
    penaltyRate: String(s.penaltyRate),
    penaltyMode: s.penaltyMode,
    graceDays: String(s.graceDays),
    notes: "",
  });
  const [rows, setRows] = useState<any[] | null>(null),
    [error, setError] = useState(""),
    [previewing, setPreviewing] = useState(false),
    [advanced, setAdvanced] = useState(false);
  const update = (k: keyof typeof form, v: string) => {
    set({
      ...form,
      [k]: v,
      ...(k === "interestMethod"
        ? {
            annualRate:
              v === "ZERO"
                ? "0"
                : form.annualRate === "0"
                  ? String(s.annualRate)
                  : form.annualRate,
          }
        : {}),
    });
    setRows(null);
  };
  const body = () => ({
    ...form,
    firstDue: fromJalali(form.firstDue),
    issuedOn: fromJalali(form.issuedOn),
  });
  const preview = async () => {
    setPreviewing(true);
    try {
      setRows(await api("/loans/preview", body()));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPreviewing(false);
    }
  };
  const save = async () => {
    let id = "";
    const ok = await run(
      async () => {
        const l = await api("/loans", body());
        id = l.id;
      },
      "وام و دفترچه اقساط ثبت شد",
      false,
    );
    if (ok) go("loans/" + id);
  };
  return (
    <>
      <div className="section-heading">
        <div>
          <button className="back-link" onClick={() => go("loans")}>
            <ArrowRight size={16} />
            بازگشت
          </button>
          <h2>ثبت وام جدید</h2>
          <p>مشخصات را وارد کنید و پیش از ثبت، جدول اقساط را ببینید.</p>
        </div>
      </div>
      <div className="panel">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void preview();
          }}
        >
          <div className="form-grid three">
            <Select
              label="وام‌گیرنده"
              value={form.memberId}
              options={{
                "": "انتخاب فرد…",
                ...Object.fromEntries(
                  data.members.map((m) => [
                    m.id,
                    `${m.fullName} — ${fa(m.phone)}`,
                  ]),
                ),
              }}
              onChange={(v) => update("memberId", v)}
              required
            />
            <Field
              label="مبلغ وام (ریال)"
              value={form.principal}
              onChange={(v) => update("principal", v)}
              type="money"
              required
              hint={
                Number(form.principal) > 0
                  ? money(Number(form.principal) / 10) + " تومان"
                  : undefined
              }
            />
            <Field
              label="تعداد اقساط ماهانه"
              value={form.count}
              onChange={(v) => update("count", v)}
              type="number"
              min={1}
              max={360}
              required
            />
            <DateField
              label="اولین سررسید"
              value={form.firstDue}
              onChange={(v) => update("firstDue", v)}
            />
            <Select
              label="روش محاسبه سود"
              value={form.interestMethod}
              onChange={(v) => update("interestMethod", v)}
              options={methods}
            />
            <Field
              label="نرخ سود سالانه (درصد)"
              value={form.annualRate}
              onChange={(v) => update("annualRate", v)}
              type="number"
              min={0}
              max={100}
              disabled={form.interestMethod === "ZERO"}
            />
          </div>
          <DateField
            label="تاریخ صدور وام"
            value={form.issuedOn}
            onChange={(v) => update("issuedOn", v)}
          />
          <button
            type="button"
            className="text-button"
            onClick={() => setAdvanced(!advanced)}
          >
            {advanced ? "بستن" : "نمایش"} تنظیمات دیرکرد این وام
          </button>
          {advanced && (
            <div className="form-grid three inset">
              <Field
                label="نرخ دیرکرد ماهانه (درصد)"
                value={form.penaltyRate}
                onChange={(v) => update("penaltyRate", v)}
                type="number"
                min={0}
                max={100}
              />
              <Select
                label="روش دیرکرد"
                value={form.penaltyMode}
                onChange={(v) => update("penaltyMode", v)}
                options={penalties}
              />
              <Field
                label="مهلت بدون جریمه (روز)"
                value={form.graceDays}
                onChange={(v) => update("graceDays", v)}
                type="number"
                min={0}
                max={365}
              />
            </div>
          )}
          <TextArea
            label="توضیحات وام"
            value={form.notes}
            onChange={(v) => update("notes", v)}
          />
          {error && (
            <div className="notice danger" role="alert">
              {error}
            </div>
          )}
          <div className="form-actions">
            <Button
              type="submit"
              tone="primary"
              disabled={previewing || !data.members.length}
            >
              <ClipboardList size={18} />
              {previewing ? "در حال محاسبه…" : "محاسبه و پیش‌نمایش اقساط"}
            </Button>
            <Button onClick={() => go("loans")}>انصراف</Button>
          </div>
        </form>
      </div>
      {rows && (
        <div className="panel">
          <div className="section-heading">
            <div>
              <h3>پیش‌نمایش دفترچه اقساط</h3>
              <p>
                جمع بازپرداخت:{" "}
                <b>
                  {money(
                    rows
                      .reduce((s, i) => s.plus(i.amount), new Decimal(0))
                      .toFixed(0),
                  )}{" "}
                  ریال
                </b>{" "}
                · جمع سود:{" "}
                {money(
                  rows
                    .reduce((s, i) => s.plus(i.interest), new Decimal(0))
                    .toFixed(0),
                )}{" "}
                ریال
              </p>
            </div>
            <Button tone="success" disabled={busy} onClick={() => void save()}>
              <Check size={18} />
              تأیید و ثبت وام
            </Button>
          </div>
          <div className="notice blue">
            سررسیدها بر اساس ماه شمسی تولید می‌شوند. شرایط این وام پس از ثبت
            ثابت می‌ماند.
          </div>
          <Table
            headers={["قسط", "سررسید شمسی", "اصل", "سود", "مبلغ قسط (ریال)"]}
          >
            {rows.map((i) => (
              <tr key={i.index}>
                <td>{fa(i.index)}</td>
                <td className="digits">{fa(toJalali(i.dueDate))}</td>
                <td>{money(i.principal)}</td>
                <td>{money(i.interest)}</td>
                <td className="amount">{money(i.amount)}</td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </>
  );
}
export function LateList() {
  const { data, modal, go } = useApp();
  const [filter, setFilter] = useState("all");
  const rows = data.loans
    .flatMap((l) =>
      l.installments
        .filter((i) => daysPastDue(i.dueDate) > 0 && i.remaining !== "0")
        .map((i) => ({ loan: l, row: i })),
    )
    .filter(({ row }) => filter === "all" || category(row) === filter)
    .sort((a, b) => daysPastDue(b.row.dueDate) - daysPastDue(a.row.dueDate));
  return (
    <div className="panel">
      <div className="section-heading">
        <div>
          <h2>اقساط پرداخت‌نشده پس از سررسید</h2>
          <p>
            دسته‌بندی بر اساس روزهای گذشته از سررسید تا {fa(toJalali(today()))}{" "}
            است؛ مهلت جریمه روی دسته اثری ندارد.
          </p>
        </div>
        <Button
          onClick={() =>
            csv(
              "arrears.csv",
              [
                "نام",
                "وام",
                "قسط",
                "سررسید",
                "دسته",
                "روز گذشته از سررسید",
                "مانده",
              ],
              rows.map(({ loan: l, row: i }) => [
                l.member.fullName,
                l.number,
                i.index,
                toJalali(i.dueDate),
                category(i),
                daysPastDue(i.dueDate),
                i.remaining,
              ]),
            )
          }
        >
          <Download size={16} />
          خروجی
        </Button>
      </div>
      <div className="toolbar">
        <Select
          label="دسته‌بندی"
          value={filter}
          onChange={setFilter}
          options={{
            all: "همه موارد",
            "پس از سررسید": "پس از سررسید — ۱ تا ۵۹ روز",
            "سررسید گذشته": "سررسید گذشته — ۶۰ تا ۱۷۹ روز",
            معوق: "معوق — ۱۸۰ تا ۵۳۹ روز",
            مشکوک‌الوصول: "مشکوک‌الوصول — ۵۴۰ روز و بیشتر",
          }}
        />
        <Badge tone="warning">{fa(rows.length)} قسط</Badge>
      </div>
      {rows.length ? (
        <Table
          headers={[
            "مشتری",
            "شماره وام",
            "قسط",
            "سررسید",
            "دسته",
            "روز گذشته از سررسید",
            "مانده با دیرکرد (ریال)",
            "عملیات",
          ]}
        >
          {rows.map(({ loan: l, row: i }) => (
            <tr key={i.id}>
              <td>
                <button
                  className="text-button"
                  onClick={() => go("loans/" + l.id)}
                >
                  {l.member.fullName}
                </button>
              </td>
              <td>{fa(l.externalId ?? l.number)}</td>
              <td>{fa(i.index)}</td>
              <td className="digits">{fa(toJalali(i.dueDate))}</td>
              <td>
                <Badge tone={categoryTone(category(i))}>{category(i)}</Badge>
              </td>
              <td className="danger-text">{fa(daysPastDue(i.dueDate))}</td>
              <td className="amount">{money(i.remaining)}</td>
              <td>
                <Button
                  tone="primary small-button"
                  onClick={() => modal(<PaymentForm loan={l} ids={[i.id]} />)}
                >
                  پرداخت
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>قسطی در این دسته وجود ندارد.</Empty>
      )}
    </div>
  );
}
export function LoanList({ pay = false }: { pay?: boolean }) {
  const { data, go, modal } = useApp();
  const [search, setSearch] = useState(""),
    [status, setStatus] = useState("all");
  const loans = data.loans.filter(
    (l) =>
      [
        l.member.fullName,
        l.member.phone,
        String(l.number),
        l.externalId ?? "",
        l.member.nationalId,
      ]
        .join(" ")
        .includes(digits(search)) &&
      (status === "all" || l.status === status),
  )
    .map((loan) => ({
      loan,
      oldestDue: loan.installments.reduce(
        (oldest, row) => row.remaining !== "0" && row.dueDate < oldest ? row.dueDate : oldest,
        "9999-12-31",
      ),
    }))
    .sort((a, b) => a.oldestDue.localeCompare(b.oldestDue) || a.loan.number - b.loan.number)
    .map(({ loan }) => loan);
  return (
    <div className="panel">
      <div className="section-heading">
        <div>
          <h2>{pay ? "جستجو و پرداخت قسط" : "لیست وام‌ها"}</h2>
          <p>
            {pay
              ? "وام‌ها بر اساس قدیمی‌ترین قسط پرداخت‌نشده مرتب شده‌اند؛ فرد یا شماره وام را جستجو کنید."
              : "قدیمی‌ترین قسط پرداخت‌نشده، اولویت بالاتر در فهرست؛ پرونده‌های تسویه‌شده در انتها"}
          </p>
        </div>
        <Button
          onClick={() =>
            csv(
              "loans.csv",
              [
                "وام",
                "نام",
                "اصل",
                "جمع اقساط",
                "دریافتی بابت اقساط",
                "مانده بدون دیرکرد",
                "دیرکرد",
                "جمع مانده",
                "دسته‌بندی",
              ],
              loans.map((l) => [
                l.number,
                l.member.fullName,
                l.principal,
                l.total,
                l.paid,
                l.remainingBase,
                l.penalty,
                l.remaining,
                loanCategory(l),
              ]),
            )
          }
        >
          <Download size={16} />
          خروجی CSV
        </Button>
      </div>
      <div className="toolbar">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="جستجوی نام، شماره همراه، کد ملی یا شماره وام"
        />
        <Select
          label="وضعیت"
          value={status}
          onChange={setStatus}
          options={{
            all: "همه وام‌ها",
            ACTIVE: "تسویه‌نشده",
            SETTLED: "تسویه‌شده",
          }}
        />
      </div>
      {loans.length ? (
        <Table
          headers={[
            "وام",
            "وام‌گیرنده",
            "اصل مبلغ (ریال)",
            "تعداد اقساط",
            "مانده با دیرکرد (ریال)",
            "وضعیت",
            "عملیات",
          ]}
        >
          {loans.map((l) => (
            <tr key={l.id}>
              <td>
                <b>{fa(l.externalId ?? l.number)}</b>
              </td>
              <td>
                <div className="person-cell">
                  <strong>{l.member.fullName}</strong>
                  <small>{fa(l.member.phone)}</small>
                </div>
              </td>
              <td className="amount">{money(l.principal)}</td>
              <td>{fa(l.count)}</td>
              <td className="amount">{money(l.remaining)}</td>
              <td>
                <Badge
                  tone={
                    l.status === "SETTLED"
                      ? "success"
                      : categoryTone(loanCategory(l))
                  }
                >
                  {l.status === "SETTLED" ? "تسویه‌شده" : loanCategory(l)}
                </Badge>
              </td>
              <td>
                <Button
                  tone="primary small-button"
                  onClick={() => go("loans/" + l.id)}
                >
                  <FileText size={15} />
                  دفترچه اقساط
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty
          action={<Button onClick={() => go("loans/new")}>ثبت وام جدید</Button>}
        >
          وامی مطابق جستجو پیدا نشد.
        </Empty>
      )}
    </div>
  );
}
export function Loans({ sub }: { sub?: string }) {
  const { data, go } = useApp();
  const loan = data.loans.find((l) => l.id === sub);
  return (
    <>
      {!loan && (
        <div className="loan-actions">
          {[
            {
              id: "new",
              title: "ثبت وام جدید",
              description: "ایجاد وام و جدول اقساط",
              icon: Plus,
            },
            {
              id: "list",
              title: "لیست وام‌ها",
              description: "مشاهده مشخصات و مانده",
              icon: ClipboardList,
            },
            {
              id: "pay",
              title: "پرداخت قسط",
              description: "جستجو و ثبت دریافت",
              icon: CreditCard,
            },
            {
              id: "late",
              title: "اقساط پس از سررسید",
              description: "پیگیری معوق و مشکوک‌الوصول",
              icon: TriangleAlert,
            },
          ].map((a) => (
            <button
              key={a.id}
              onClick={() => go(a.id === "list" ? "loans" : "loans/" + a.id)}
              className={(sub ?? "list") === a.id ? "selected" : ""}
            >
              <a.icon size={23} />
              <b>{a.title}</b>
              <small>{a.description}</small>
            </button>
          ))}
        </div>
      )}
      {loan ? (
        <LoanBook loan={loan} />
      ) : sub === "new" ? (
        <NewLoan />
      ) : sub === "late" ? (
        <LateList />
      ) : (
        <LoanList pay={sub === "pay"} />
      )}
    </>
  );
}
