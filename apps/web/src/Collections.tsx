import { SmsComposer } from "./SmsComposer";
import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Clock3,
  MessageSquare,
  PhoneCall,
  Plus,
  RefreshCw,
} from "lucide-react";
import { fromJalali, iso, today, toJalali } from "@mehran/domain";
import { useApp } from "./state";
import { api, fa, money } from "./lib";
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
import type { FollowUp, Loan } from "./types";
const contacts = {
  CALL: "تماس تلفنی",
  SMS: "پیگیری از طریق پیامک",
  IN_PERSON: "مراجعه حضوری",
  OTHER: "سایر",
};
const outcomes = {
  CONTACTED: "گفت‌وگو انجام شد",
  NO_ANSWER: "پاسخ نداد",
  PROMISE: "وعده پرداخت",
  REFUSED: "عدم پذیرش پرداخت",
  OTHER: "سایر",
};
const smsLabels: Record<string, string> = {
  QUEUED: "در صف",
  SENDING: "در حال ارسال",
  SENT: "پذیرفته‌شده توسط سرویس",
  SIMULATED: "آزمایشی؛ ارسال نشده",
  RETRY: "در انتظار تلاش مجدد",
  FAILED: "ناموفق",
  UNKNOWN: "نتیجه نامشخص",
  HELD: "نیازمند بررسی",
  CANCELLED: "لغوشده",
  SKIPPED: "نیاز به ارسال برطرف شده",
};
const deliveryLabels: Record<string, string> = {
  UNCONFIRMED: "تحویل تأیید نشده",
  PENDING: "در انتظار تحویل / نزد مخابرات",
  DELIVERED: "تحویل به گوشی",
  UNDELIVERED: "تحویل نشده",
  FAILED: "خطای ارسال از خط",
  BLOCKED: "مسدود توسط گیرنده",
  CANCELLED: "لغو یا برگشت هزینه",
  INVALID: "شناسه نامعتبر یا منقضی",
};
const attemptLabel = (status: string) =>
  status.startsWith("DELIVERY_")
    ? (deliveryLabels[status.slice(9)] ?? status)
    : (smsLabels[status] ?? status);
const smsKinds: Record<string, string> = {
  DIRECT: "پیام مستقیم",
  MANUAL: "یادآوری دستی",
  REMINDER: "یادآوری سررسید",
  OVERDUE: "یادآوری دیرکرد",
  PAYMENT: "تأیید پرداخت",
  RESEND: "ارسال مجدد",
};
export function FollowUpForm({
  loan,
  previous,
}: {
  loan: Loan;
  previous?: FollowUp;
}) {
  const { run, close, busy } = useApp();
  const [form, set] = useState({
      contactType: previous?.contactType ?? "CALL",
      outcome: previous?.outcome ?? "CONTACTED",
      note: previous?.note ?? "",
      promisedOn: previous?.promisedOn
        ? toJalali(previous.promisedOn)
        : toJalali(today()),
      promisedAmount: previous?.promisedAmount ?? "",
      nextOn: previous?.nextOn ? toJalali(previous.nextOn) : toJalali(today()),
      status: previous?.status ?? "OPEN",
      changeReason: "",
    }),
    [scheduled, setScheduled] = useState(previous ? !!previous.nextOn : true);
  const update = (k: string, v: string) => set({ ...form, [k]: v });
  return (
    <Modal
      title={previous ? "اصلاح مستند پیگیری وصول" : "ثبت پیگیری وصول"}
      onClose={close}
    >
      <div className="payment-person">
        <b>{loan.member.fullName}</b>
        <small>
          وام {fa(loan.externalId ?? loan.number)} · مانده{" "}
          {money(loan.remaining)} ریال
        </small>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () =>
              api("/loans/" + loan.id + "/follow-ups", {
                ...form,
                ...(previous ? { replacesId: previous.id } : {}),
                promisedOn:
                  form.outcome === "PROMISE"
                    ? fromJalali(form.promisedOn)
                    : null,
                promisedAmount:
                  form.outcome === "PROMISE" ? form.promisedAmount : null,
                nextOn: scheduled ? fromJalali(form.nextOn) : null,
              }),
            "پیگیری و سند آن ثبت شد",
          );
        }}
      >
        <div className="form-grid">
          <Select
            label="روش پیگیری"
            value={form.contactType}
            onChange={(v) => update("contactType", v)}
            options={contacts}
          />
          <Select
            label="نتیجه پیگیری"
            value={form.outcome}
            onChange={(v) => update("outcome", v)}
            options={outcomes}
          />
        </div>
        {form.contactType === "SMS" && (
          <p className="notice blue">
            این فرم فقط سابقه پیگیری را ثبت می‌کند. برای فرستادن پیام از «ارسال
            پیام مستقیم» استفاده کنید.
          </p>
        )}
        <TextArea
          label="شرح پیگیری"
          value={form.note}
          onChange={(v) => update("note", v)}
          required
        />
        {form.outcome === "PROMISE" && (
          <div className="form-grid">
            <DateField
              label="تاریخ وعده پرداخت"
              value={form.promisedOn}
              onChange={(v) => update("promisedOn", v)}
            />
            <Field
              label="مبلغ وعده پرداخت (ریال)"
              type="money"
              value={form.promisedAmount}
              onChange={(v) => update("promisedAmount", v)}
              required
            />
          </div>
        )}
        <label className="check-field">
          <input
            type="checkbox"
            checked={scheduled}
            onChange={(e) => setScheduled(e.target.checked)}
          />
          ثبت موعد پیگیری بعدی
        </label>
        <div className="form-grid">
          {scheduled && (
            <DateField
              label="پیگیری بعدی"
              value={form.nextOn}
              onChange={(v) => update("nextOn", v)}
            />
          )}
          <Select
            label="وضعیت پیگیری"
            value={form.status}
            onChange={(v) => update("status", v)}
            options={{ OPEN: "باز", DONE: "انجام‌شده" }}
          />
        </div>
        {previous && (
          <TextArea
            label="علت اصلاح پیگیری"
            value={form.changeReason}
            onChange={(v) => update("changeReason", v)}
            required
          />
        )}
        <div className="form-actions">
          <Button type="submit" tone="primary" disabled={busy}>
            ثبت سند پیگیری
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
export function FollowUps({ loan }: { loan: Loan }) {
  const { data, modal, close } = useApp();
  const replaced = new Set(loan.followUps.map((f) => f.replacesId));
  return (
    <div>
      <div className="section-heading">
        <div>
          <h3>پیگیری‌های وصول</h3>
          <p>نسخه قبلی پیگیری پس از اصلاح باقی می‌ماند.</p>
        </div>
        <div className="row-actions">
          <Button onClick={() => modal(<SmsComposer loan={loan} />)}>
            ارسال پیام مستقیم
          </Button>
          <Button
            onClick={() =>
              modal(
                <Modal title="پیامک‌های این وام" wide onClose={close}>
                  <SmsPage initialLoanId={loan.id} />
                </Modal>,
              )
            }
          >
            سوابق پیامک
          </Button>
          <Button
            tone="primary"
            onClick={() => modal(<FollowUpForm loan={loan} />)}
          >
            <Plus size={16} />
            پیگیری جدید
          </Button>
        </div>
      </div>
      {loan.followUps.length ? (
        <div className="followup-list">
          {loan.followUps.map((f) => (
            <div
              key={f.id}
              className={
                "followup-card " + (replaced.has(f.id) ? "superseded" : "")
              }
            >
              <div className="section-heading">
                <b>
                  {contacts[f.contactType as keyof typeof contacts]} ·{" "}
                  {outcomes[f.outcome as keyof typeof outcomes]}
                </b>
                <Badge
                  tone={
                    replaced.has(f.id)
                      ? "neutral"
                      : f.status === "DONE"
                        ? "success"
                        : "blue"
                  }
                >
                  {replaced.has(f.id)
                    ? "نسخه قبلی"
                    : f.status === "DONE"
                      ? "انجام‌شده"
                      : "باز"}
                </Badge>
              </div>
              <p>{f.note}</p>
              <div className="followup-meta">
                <span>
                  {f.actorName} · {fa(toJalali(f.createdAt))}
                </span>
                {f.promisedOn && (
                  <span>
                    وعده: {fa(toJalali(f.promisedOn))} ·{" "}
                    {money(f.promisedAmount ?? 0)} ریال
                  </span>
                )}
                {f.nextOn && <span>پیگیری بعدی: {fa(toJalali(f.nextOn))}</span>}
              </div>
              {f.changeReason && <small>علت اصلاح: {f.changeReason}</small>}
              {!replaced.has(f.id) &&
                (data.user.role === "ADMIN" || data.user.id === f.actorId) && (
                  <Button
                    onClick={() =>
                      modal(<FollowUpForm loan={loan} previous={f} />)
                    }
                  >
                    اصلاح / بستن با سند جدید
                  </Button>
                )}
            </div>
          ))}
        </div>
      ) : (
        <Empty>پیگیری ثبت نشده است.</Empty>
      )}
    </div>
  );
}
export function ReminderForm({ loan }: { loan: Loan }) {
  const { data, run, close, busy } = useApp();
  const rows = loan.installments.filter((i) => i.remaining !== "0");
  const [id, setId] = useState(
      rows.find((i) => i.lateDays > 0)?.id ?? rows[0]?.id ?? "",
    ),
    [reason, setReason] = useState("یادآوری پرداخت قسط"),
    [key] = useState(() => crypto.randomUUID());
  return (
    <Modal title="ثبت یادآوری پیامکی" onClose={close}>
      <div className="notice blue">
        پیام برای {loan.member.fullName} به شماره {fa(loan.member.phone)} وارد
        صف می‌شود.{" "}
        {data.services.sms.simulation
          ? "حالت آزمایشی فعال است؛ ارسال واقعی انجام نمی‌شود."
          : "پذیرش سرویس با تأیید تحویل به گوشی متفاوت است."}
      </div>
      {!data.settings.smsEnabled || !data.services.sms.configured ? (
        <div className="notice warning">
          برای ارسال، تنظیمات پیامک و مشخصات سرویس در env باید فعال باشند.
        </div>
      ) : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () =>
              api("/loans/" + loan.id + "/reminders", {
                installmentId: id,
                reason,
                idempotencyKey: key,
              }),
            "یادآوری در صف ثبت شد",
          );
        }}
      >
        <Select
          label="قسط یادآوری"
          value={id}
          onChange={setId}
          options={Object.fromEntries(
            rows.map((i) => [
              i.id,
              `قسط ${fa(i.index)} — ${fa(toJalali(i.dueDate))} — ${money(i.remaining)} ریال`,
            ]),
          )}
        />
        <TextArea
          label="علت ارسال یادآوری"
          value={reason}
          onChange={setReason}
          required
        />
        <div className="form-actions">
          <Button
            type="submit"
            tone="primary"
            disabled={
              busy ||
              !id ||
              !data.settings.smsEnabled ||
              !data.services.sms.configured
            }
          >
            ثبت در صف ارسال
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
function SmsAction({
  message,
  action,
  onDone,
}: {
  message: any;
  action: string;
  onDone: () => Promise<void>;
}) {
  const { run, close, busy } = useApp();
  const [reason, setReason] = useState(""),
    [confirm, setConfirm] = useState(false);
  return (
    <Modal
      title={action === "cancel" ? "لغو پیام در صف" : "درخواست ارسال مجدد پیام"}
      onClose={close}
    >
      {message.status === "UNKNOWN" && (
        <label className="check-field">
          <input
            type="checkbox"
            checked={confirm}
            onChange={(e) => setConfirm(e.target.checked)}
          />
          وضعیت سرویس را بررسی کرده‌ام؛ احتمال دریافت تکراری را می‌پذیرم.
        </label>
      )}
      <p className="help-text">
        متن قبلی تغییر نمی‌کند؛ اقدام جدید سند جداگانه دارد.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api("/sms/" + message.id + "/action", {
              action,
              reason,
              confirmUnknown: confirm,
              idempotencyKey: crypto.randomUUID(),
            });
            await onDone();
          }, "سند اقدام پیامک ثبت شد");
        }}
      >
        <TextArea
          label="علت اقدام روی پیامک"
          value={reason}
          onChange={setReason}
          required
        />
        <div className="form-actions">
          <Button
            type="submit"
            disabled={busy || (message.status === "UNKNOWN" && !confirm)}
          >
            ثبت اقدام
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function SmsPage({ initialLoanId = "" }: { initialLoanId?: string }) {
  const { data, run, busy, modal, close } = useApp();
  const [rows, setRows] = useState<any[]>([]),
    [filter, setFilter] = useState("all"),
    [deliveryFilter, setDeliveryFilter] = useState("all"),
    [loanFilter, setLoanFilter] = useState(initialLoanId);
  const load = useCallback(async () => {
    setRows(
      await api(
        "/sms" +
          (loanFilter ? `?loanId=${encodeURIComponent(loanFilter)}` : ""),
      ),
    );
  }, [loanFilter]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      void load().catch(() => {});
    }, 15000);
    return () => window.clearInterval(timer);
  }, [load]);
  const visibleRows = rows.filter(
    (r) =>
      (filter === "all" || r.status === filter) &&
      (deliveryFilter === "all" ||
        (r.status === "SENT" && r.deliveryStatus === deliveryFilter)),
  );
  return (
    <>
      <div className="section-heading">
        <div>
          <h3>صف و سوابق پیامک</h3>
          <p>
            {data.services.sms.simulation
              ? "حالت آزمایشی؛ پیام‌های آزمایشی ارسال واقعی ندارند"
              : data.services.sms.configured
                ? "سرویس پیکربندی شده است"
                : "سرویس پیامک هنوز پیکربندی نشده است"}
          </p>
        </div>
        <div className="row-actions">
          <Button
            tone="primary"
            disabled={!data.loans.length}
            onClick={() =>
              modal(
                <SmsComposer
                  loan={data.loans.find((l) => l.id === loanFilter)}
                  onDone={load}
                />,
              )
            }
          >
            ارسال پیام مستقیم
          </Button>
          <Button
            disabled={busy || data.services.sms.provider !== "kavenegar"}
            onClick={() =>
              void run(
                async () => {
                  await api("/sms/status", {});
                  await load();
                },
                "وضعیت تحویل بررسی شد",
                false,
              )
            }
          >
            استعلام تحویل از کاوه‌نگار
          </Button>
          <Button onClick={() => void load()}>
            <RefreshCw size={15} />
            به‌روزرسانی
          </Button>
          {data.user.role === "ADMIN" && (
            <Button
              disabled={
                busy ||
                !data.services.sms.configured ||
                !data.settings.smsEnabled ||
                !data.settings.smsAutomaticReminders
              }
              onClick={() =>
                void run(
                  async () => {
                    await api("/sms/plan", {});
                    await load();
                  },
                  "بررسی یادآوری‌های سررسید انجام شد",
                  false,
                )
              }
            >
              بررسی یادآوری‌های امروز
            </Button>
          )}
        </div>
      </div>
      <div className="form-grid three">
        <Select
          label="پیامک‌های وام"
          value={loanFilter}
          onChange={setLoanFilter}
          options={{
            "": "همه وام‌ها",
            ...Object.fromEntries(
              data.loans.map((l) => [
                l.id,
                `${l.member.fullName} — وام ${fa(l.externalId ?? l.number)}`,
              ]),
            ),
          }}
        />
        <Select
          label="وضعیت تحویل به گوشی"
          value={deliveryFilter}
          onChange={setDeliveryFilter}
          options={{ all: "همه وضعیت‌های تحویل", ...deliveryLabels }}
        />
        <Select
          label="وضعیت پیامک"
          value={filter}
          onChange={setFilter}
          options={{ all: "همه وضعیت‌ها", ...smsLabels }}
        />
      </div>
      <p className="help-text">
        پذیرش سرویس، تحویل به گوشی نیست. ارسال گروهی ممکن است در انتظار بررسی
        پشتیبانی باشد. ارسال واقعی فقط در بازهٔ ۰۷:۰۰ تا ۲۱:۵۹ تهران انجام
        می‌شود و «لغو۱۱» به انتهای پیام‌ها افزوده می‌شود. وضعیت تحویل کاوه‌نگار
        خودکار بررسی می‌شود؛ استعلام هر پیام حداقل یک دقیقه فاصله دارد. آخرین
        ۲۰۰ پیام نمایش داده می‌شود.
      </p>
      {visibleRows.length ? (
        <Table
          headers={[
            "تاریخ",
            "گیرنده و نوع پیام",
            "متن",
            "وضعیت ارسال",
            "تحویل به گوشی",
            "تلاش‌ها",
            "عملیات",
          ]}
        >
          {visibleRows.map((r) => (
            <tr key={r.id}>
              <td>{fa(toJalali(r.createdAt))}</td>
              <td>
                {data.members.find((m) => m.id === r.memberId)?.fullName ?? "—"}
                <br />
                {fa(r.phone)}
                <br />
                <small>{smsKinds[r.kind] ?? r.kind}</small>
              </td>
              <td className="wrap-cell sms-text">{r.text}</td>
              <td>
                <Badge
                  tone={
                    r.status === "SENT"
                      ? "success"
                      : r.status === "SIMULATED"
                        ? "blue"
                        : ["FAILED", "UNKNOWN"].includes(r.status)
                          ? "danger"
                          : "neutral"
                  }
                >
                  {!data.settings.smsAutomaticReminders &&
                  ["REMINDER", "OVERDUE"].includes(r.kind) &&
                  ["QUEUED", "RETRY"].includes(r.status)
                    ? "یادآوری خودکار متوقف است"
                    : (smsLabels[r.status] ?? r.status)}
                </Badge>
                {["QUEUED", "RETRY"].includes(r.status) &&
                  new Date(r.availableAt).getTime() > Date.now() && (
                    <small className="help-text">
                      نوبت ارسال:{" "}
                      {fa(
                        new Date(r.availableAt).toLocaleString("fa-IR", {
                          timeZone: "Asia/Tehran",
                        }),
                      )}
                    </small>
                  )}
              </td>
              <td>
                {r.status === "SIMULATED" ? (
                  "ارسال واقعی ندارد"
                ) : r.status !== "SENT" ? (
                  "—"
                ) : (
                  <>
                    <Badge
                      tone={
                        r.deliveryStatus === "DELIVERED"
                          ? "success"
                          : [
                                "FAILED",
                                "BLOCKED",
                                "UNDELIVERED",
                                "INVALID",
                              ].includes(r.deliveryStatus)
                            ? "danger"
                            : "neutral"
                      }
                    >
                      {deliveryLabels[r.deliveryStatus] ?? "تحویل تأیید نشده"}
                    </Badge>
                    {r.deliveryCheckedAt && (
                      <small className="help-text">
                        آخرین استعلام:{" "}
                        {fa(
                          new Date(r.deliveryCheckedAt).toLocaleString(
                            "fa-IR",
                            { timeZone: "Asia/Tehran" },
                          ),
                        )}
                      </small>
                    )}
                  </>
                )}
              </td>
              <td>{fa(r.attempts)}</td>
              <td>
                <div className="row-actions">
                  <Button
                    onClick={() =>
                      modal(
                        <Modal
                          title="سوابق تلاش ارسال پیامک"
                          wide
                          onClose={close}
                        >
                          <p>{r.text}</p>
                          <p className="help-text">
                            شناسه سرویس: {r.providerId ?? "—"} · {r.lastError}
                          </p>
                          <Table headers={["زمان", "وضعیت", "شرح"]}>
                            {r.deliveries.map((a: any) => (
                              <tr key={a.id}>
                                <td>{fa(toJalali(a.createdAt))}</td>
                                <td>{attemptLabel(a.status)}</td>
                                <td className="wrap-cell">{a.detail}</td>
                              </tr>
                            ))}
                          </Table>
                        </Modal>,
                      )
                    }
                  >
                    سوابق
                  </Button>
                  {data.user.role === "ADMIN" &&
                    ["QUEUED", "RETRY"].includes(r.status) && (
                      <Button
                        onClick={() =>
                          modal(
                            <SmsAction
                              message={r}
                              action="cancel"
                              onDone={load}
                            />,
                          )
                        }
                      >
                        لغو صف
                      </Button>
                    )}
                  {data.user.role === "ADMIN" &&
                    ["FAILED", "UNKNOWN", "HELD", "CANCELLED"].includes(
                      r.status,
                    ) && (
                      <Button
                        onClick={() =>
                          modal(
                            <SmsAction
                              message={r}
                              action="resend"
                              onDone={load}
                            />,
                          )
                        }
                      >
                        ارسال مجدد
                      </Button>
                    )}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>پیامکی در این بخش ثبت نشده است.</Empty>
      )}
    </>
  );
}
export function Collections() {
  const { data, modal, go } = useApp();
  const [tab, setTab] = useState("follow"),
    [filter, setFilter] = useState("today"),
    [search, setSearch] = useState(""),
    [loanId, setLoanId] = useState("");
  const entries = data.loans
    .flatMap((l) => {
      const replaced = new Set(l.followUps.map((f) => f.replacesId));
      return l.followUps
        .filter((f) => !replaced.has(f.id))
        .map((f) => ({ loan: l, follow: f }));
    })
    .filter(
      ({ loan: l, follow: f }) =>
        l.member.fullName.includes(search) &&
        (filter === "all" ||
          (filter === "today" &&
            f.status === "OPEN" &&
            !!f.nextOn &&
            iso(f.nextOn) <= today()) ||
          (filter === "promise" &&
            f.status === "OPEN" &&
            !!f.promisedOn &&
            iso(f.promisedOn) < today() &&
            l.remaining !== "0") ||
          (filter === "open" && f.status === "OPEN")),
    )
    .sort((a, b) =>
      (a.follow.nextOn ?? "9999").localeCompare(b.follow.nextOn ?? "9999"),
    );
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>پیگیری وصول و یادآوری‌ها</h2>
          <p>ثبت تماس‌ها، وعده پرداخت و سوابق ارسال پیامک</p>
        </div>
      </div>
      <div className="panel">
        <div className="segmented">
          <button
            className={tab === "follow" ? "active" : ""}
            onClick={() => setTab("follow")}
          >
            پیگیری وصول
          </button>
          <button
            className={tab === "sms" ? "active" : ""}
            onClick={() => setTab("sms")}
          >
            پیامک‌ها
          </button>
        </div>
        <div className="record-space">
          {tab === "sms" ? (
            <SmsPage initialLoanId={loanId} />
          ) : (
            <>
              <div className="toolbar">
                <SearchBox
                  value={search}
                  onChange={setSearch}
                  placeholder="جستجوی نام در پیگیری‌ها"
                />
                <Select
                  label="نمایش پیگیری‌ها"
                  value={filter}
                  onChange={setFilter}
                  options={{
                    today: "موعد پیگیری امروز و گذشته",
                    promise: "وعده‌های گذشته و تسویه‌نشده",
                    open: "همه پیگیری‌های باز",
                    all: "همه پیگیری‌ها",
                  }}
                />
              </div>
              <div className="toolbar">
                <Select
                  label="انتخاب وام برای پیگیری"
                  value={loanId}
                  onChange={setLoanId}
                  options={{
                    "": "انتخاب وام…",
                    ...Object.fromEntries(
                      data.loans.map((l) => [
                        l.id,
                        `${l.member.fullName} — وام ${fa(l.externalId ?? l.number)}`,
                      ]),
                    ),
                  }}
                />
                <div className="row-actions">
                  <Button
                    tone="primary"
                    disabled={!loanId}
                    onClick={() =>
                      modal(
                        <FollowUpForm
                          loan={data.loans.find((l) => l.id === loanId)!}
                        />,
                      )
                    }
                  >
                    <Plus size={16} />
                    ثبت پیگیری
                  </Button>
                  <Button
                    disabled={!loanId}
                    onClick={() =>
                      modal(
                        <ReminderForm
                          loan={data.loans.find((l) => l.id === loanId)!}
                        />,
                      )
                    }
                  >
                    <MessageSquare size={16} />
                    یادآوری پیامکی
                  </Button>
                  <Button
                    disabled={!loanId}
                    onClick={() =>
                      modal(
                        <SmsComposer
                          loan={data.loans.find((l) => l.id === loanId)}
                        />,
                      )
                    }
                  >
                    ارسال پیام مستقیم
                  </Button>
                  <Button disabled={!loanId} onClick={() => setTab("sms")}>
                    سوابق و وضعیت پیامک‌ها
                  </Button>
                </div>
              </div>
              {entries.length ? (
                <Table
                  headers={[
                    "فرد و وام",
                    "نتیجه",
                    "شرح",
                    "وعده پرداخت",
                    "پیگیری بعدی",
                    "وضعیت",
                    "عملیات",
                  ]}
                >
                  {entries.map(({ loan: l, follow: f }) => (
                    <tr key={f.id}>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => go("loans/" + l.id)}
                        >
                          {l.member.fullName}
                          <br />
                          وام {fa(l.externalId ?? l.number)}
                        </button>
                      </td>
                      <td>{outcomes[f.outcome as keyof typeof outcomes]}</td>
                      <td className="wrap-cell">{f.note}</td>
                      <td>
                        {f.promisedOn ? (
                          <>
                            {fa(toJalali(f.promisedOn))}
                            <br />
                            {money(f.promisedAmount ?? 0)} ریال
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{f.nextOn ? fa(toJalali(f.nextOn)) : "—"}</td>
                      <td>
                        <Badge
                          tone={f.status === "DONE" ? "success" : "warning"}
                        >
                          {f.status === "DONE" ? "انجام‌شده" : "باز"}
                        </Badge>
                      </td>
                      <td>
                        <Button
                          onClick={() =>
                            modal(<FollowUpForm loan={l} previous={f} />)
                          }
                        >
                          اصلاح / بستن
                        </Button>
                      </td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Empty>پیگیری مطابق این فیلتر وجود ندارد.</Empty>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
