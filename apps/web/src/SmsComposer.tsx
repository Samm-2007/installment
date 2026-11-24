import { useState } from "react";
import { today, toJalali, withSmsOptOut } from "@mehran/domain";
import { useApp } from "./state";
import { api, fa, money } from "./lib";
import { Button, Modal, Select, TextArea } from "./ui";
import type { Loan } from "./types";

export function SmsComposer({
  loan,
  onDone,
}: {
  loan?: Loan;
  onDone?: () => Promise<void>;
}) {
  const { data, run, close, busy } = useApp();
  const initialLoan = loan ?? data.loans[0];
  const [loanId, setLoanId] = useState(initialLoan?.id ?? "");
  const [installmentId, setInstallmentId] = useState(
    initialLoan?.installments.find((i) => i.remaining !== "0")?.id ?? "",
  );
  const current = data.loans.find((l) => l.id === loanId);
  const openRows =
    current?.installments.filter((i) => i.remaining !== "0") ?? [];
  const [key] = useState(() => crypto.randomUUID());
  const [preset, setPreset] = useState("CUSTOM");
  const [body, setBody] = useState("");
  const [reason, setReason] = useState("ارسال مستقیم پیام به مشتری");
  function presetText(
    choice: string,
    selected: Loan | undefined,
    rowId: string,
  ) {
    if (!selected || choice === "CUSTOM") return "";
    const row = selected.installments.find((i) => i.id === rowId);
    const values: Record<string, string> = {
      name: selected.member.fullName,
      loan: String(selected.externalId ?? selected.number),
      organization: data.settings.organization,
      installment: String(row?.index ?? ""),
      dueDate: row ? toJalali(row.dueDate) : "",
      amount: money(row?.remaining ?? selected.remaining),
      lateDays: String(row?.lateDays ?? 0),
      dueStatus:
        row && row.dueDate.slice(0, 10) > today()
          ? "سررسید می‌شود"
          : "سررسید شده است",
    };
    const template =
      choice === "REMINDER"
        ? data.settings.smsReminderTemplate
        : choice === "OVERDUE"
          ? data.settings.smsOverdueTemplate
          : "{name} گرامی، لطفاً برای پیگیری وضعیت پرداخت اقساط وام {loan} با صندوق هماهنگ فرمایید. {organization}";
    return template.replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);
  }
  const allowed = data.settings.smsEnabled && data.services.sms.configured;
  return (
    <Modal title="ارسال مستقیم پیامک" onClose={close}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await api(`/loans/${loanId}/messages`, {
              text: body,
              reason,
              idempotencyKey: key,
            });
            await onDone?.();
          }, "پیام مستقیم در صف ارسال ثبت شد");
        }}
      >
        <Select
          label="گیرنده پیامک"
          value={loanId}
          onChange={(value) => {
            const selected = data.loans.find((l) => l.id === value);
            const first =
              selected?.installments.find((i) => i.remaining !== "0")?.id ?? "";
            setLoanId(value);
            setInstallmentId(first);
            setPreset("CUSTOM");
            setBody("");
          }}
          options={Object.fromEntries(
            data.loans.map((l) => [
              l.id,
              `${l.member.fullName} — ${fa(l.member.phone)} — وام ${fa(l.externalId ?? l.number)}`,
            ]),
          )}
        />
        {openRows.length > 0 && ["REMINDER", "OVERDUE"].includes(preset) && (
          <Select
            label="قسط برای درج در متن آماده"
            value={installmentId}
            onChange={(value) => {
              setInstallmentId(value);
              setBody(presetText(preset, current, value));
            }}
            options={Object.fromEntries(
              openRows.map((row) => [
                row.id,
                `قسط ${fa(row.index)} — ${fa(toJalali(row.dueDate))}`,
              ]),
            )}
          />
        )}
        <Select
          label="انتخاب متن پیام"
          value={preset}
          onChange={(value) => {
            setPreset(value);
            setBody(presetText(value, current, installmentId));
          }}
          options={{
            CUSTOM: "متن دلخواه",
            FOLLOW_UP: "درخواست هماهنگی با صندوق",
            ...(openRows.length
              ? { REMINDER: "یادآوری سررسید", OVERDUE: "یادآوری قسط معوق" }
              : {}),
          }}
        />
        <TextArea
          label="متن نهایی پیامک"
          value={body}
          onChange={setBody}
          required
        />
        <p className="help-text">
          {fa(body.length)} از ۱۰۰۰ نویسه. متن آماده قابل ویرایش است؛ همین متن
          ارسال خواهد شد. عبارت «لغو۱۱» خودکار به انتهای پیام اضافه می‌شود.
        </p>
        {body.trim() && (
          <div
            className="notice blue"
            style={{ whiteSpace: "pre-wrap" }}
            aria-label="پیش‌نمایش متن ارسالی"
          >
            {withSmsOptOut(body)}
          </div>
        )}
        <TextArea
          label="علت ارسال پیام مستقیم"
          value={reason}
          onChange={setReason}
          required
        />
        <div className={allowed ? "notice blue" : "notice warning"}>
          {!allowed
            ? "برای ارسال، سرویس و ارسال پیامک را در تنظیمات فعال کنید."
            : data.services.sms.simulation
              ? "حالت آزمایشی فعال است؛ پیام واقعی ارسال نمی‌شود."
              : `پیام به ${fa(current?.member.phone ?? "")} در صف ارسال مستقیم قرار می‌گیرد. زمان‌بندی یادآوری روی این پیام اعمال نمی‌شود.`}
        </div>
        <p className="help-text">
          ارسال واقعی فقط از ۰۷:۰۰ تا ۲۱:۵۹ تهران انجام می‌شود؛ خارج این بازه،
          پیام تا ساعت ۷ صبح در صف می‌ماند. پیام‌های گروهی ممکن است در انتظار
          بررسی پشتیبانی باشند. نتیجه را در تب پیامک‌ها بررسی کنید.
        </p>
        <div className="form-actions">
          <Button
            type="submit"
            tone="primary"
            disabled={
              busy || !allowed || !loanId || !body.trim() || body.length > 1000
            }
          >
            ارسال پیامک
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
