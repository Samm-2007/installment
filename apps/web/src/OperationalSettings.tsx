import { useApp } from "./state";
import { Badge, Field, Select, TextArea } from "./ui";
import type { Settings } from "./types";
export function OperationalSettings({
  form,
  update,
}: {
  form: Settings;
  update: (key: string, value: unknown) => void;
}) {
  const { data } = useApp();
  return (
    <>
      <div className="form-divider" />
      <h3>بخشودگی مستقل دیرکرد</h3>
      <div className="form-grid three">
        <Select
          label="امکان بخشودگی دیرکرد"
          value={String(form.waiverEnabled)}
          onChange={(v) => update("waiverEnabled", v === "true")}
          options={{ true: "فعال", false: "غیرفعال" }}
        />
        <Field
          label="حداکثر بخشودگی از دیرکرد باقی‌مانده (درصد)"
          type="number"
          min={0}
          max={100}
          value={form.waiverMaxPercent}
          onChange={(v) => update("waiverMaxPercent", v)}
        />
        <Select
          label="روند تأیید بخشودگی"
          value={String(form.waiverApprovalRequired)}
          onChange={(v) => update("waiverApprovalRequired", v === "true")}
          options={{
            true: "درخواست و تأیید در کارتابل",
            false: "ثبت مستقیم فقط توسط مدیر",
          }}
        />
      </div>
      <p className="help-text">
        بخشودگی، دریافت وجه محسوب نمی‌شود. هر بخشودگی و برگشت آن سند مستقل دارد.
      </p>
      <div className="form-divider" />
      <h3>تسویه زودتر از موعد</h3>
      <div className="form-grid three">
        <Select
          label="امکان تسویه زودهنگام"
          value={String(form.settlementEnabled)}
          onChange={(v) => update("settlementEnabled", v === "true")}
          options={{ true: "فعال", false: "غیرفعال" }}
        />
        <Field
          label="تخفیف سود پرداخت‌نشده اقساط آینده (درصد)"
          type="number"
          min={0}
          max={100}
          value={form.settlementRebatePercent}
          onChange={(v) => update("settlementRebatePercent", v)}
        />
        <Field
          label="بخشودگی دیرکرد هنگام تسویه (درصد)"
          type="number"
          min={0}
          max={100}
          value={form.settlementPenaltyWaiverPercent}
          onChange={(v) => update("settlementPenaltyWaiverPercent", v)}
        />
        <Select
          label="روند تأیید تسویه زودهنگام"
          value={String(form.settlementApprovalRequired)}
          onChange={(v) => update("settlementApprovalRequired", v === "true")}
          options={{
            true: "درخواست و تأیید در کارتابل",
            false: "ثبت مستقیم فقط توسط مدیر",
          }}
        />
      </div>
      <div className="notice blue">
        این سیاست‌ها هنگام صدور سند بخشودگی یا تسویه اعمال می‌شوند. نرخ‌های
        قراردادی وام قبلی تغییر نمی‌کنند. مبلغ تخفیف و مبلغ دریافتی جدا ثبت
        می‌شوند.
      </div>
      <div className="form-divider" />
      <h3>یادآوری و تأیید پیامکی</h3>
      <div className="service-badges">
        <Badge tone={data.services.sms.configured ? "success" : "warning"}>
          {data.services.sms.configured
            ? data.services.sms.simulation
              ? "حالت آزمایشی؛ بدون ارسال واقعی"
              : "سرویس پیکربندی شده"
            : "سرویس پیامک در env تنظیم نشده"}
        </Badge>
        <Badge tone={data.services.storage.configured ? "success" : "warning"}>
          {data.services.storage.configured
            ? "ذخیره‌ساز مدارک پیکربندی شده"
            : "ذخیره‌ساز مدارک در env تنظیم نشده"}
        </Badge>
      </div>
      <div className="form-grid three">
        <Select
          label="ارسال پیامک"
          value={String(form.smsEnabled)}
          onChange={(v) => update("smsEnabled", v === "true")}
          options={{ true: "فعال", false: "غیرفعال" }}
        />
        <Field
          label="یادآوری چند روز پیش از سررسید"
          type="number"
          min={0}
          max={60}
          value={form.smsBeforeDays}
          onChange={(v) => update("smsBeforeDays", Number(v))}
        />
        <Field
          label="تکرار یادآوری دیرکرد هر چند روز"
          type="number"
          min={1}
          max={365}
          value={form.smsOverdueEveryDays}
          onChange={(v) => update("smsOverdueEveryDays", Number(v))}
        />
        <Field
          label="ساعت آغاز یادآوری به وقت تهران"
          type="number"
          min={0}
          max={23}
          value={form.smsHour}
          onChange={(v) => update("smsHour", Number(v))}
        />
        <Select
          label="پیامک تأیید ثبت دریافت"
          value={String(form.smsPaymentConfirmation)}
          onChange={(v) => update("smsPaymentConfirmation", v === "true")}
          options={{ true: "فعال", false: "غیرفعال" }}
        />
      </div>
      <p className="help-text">
        متغیرهای متن:{" "}
        {
          "{name}، {loan}، {installment}، {amount}، {dueDate}، {lateDays}، {receipt}، {organization}"
        }
        . برای ارسال در روز سررسید، تعداد روز پیش از سررسید را صفر بگذارید. بدون مشخصات سرویس، ارسال واقعی انجام نمی‌شود.
      </p>
      <TextArea
        label="متن یادآوری سررسید"
        value={form.smsReminderTemplate}
        onChange={(v) => update("smsReminderTemplate", v)}
      />
      <TextArea
        label="متن یادآوری دیرکرد"
        value={form.smsOverdueTemplate}
        onChange={(v) => update("smsOverdueTemplate", v)}
      />
      <TextArea
        label="متن تأیید دریافت"
        value={form.smsPaymentTemplate}
        onChange={(v) => update("smsPaymentTemplate", v)}
      />
    </>
  );
}
