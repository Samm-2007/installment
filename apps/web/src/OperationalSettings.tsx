import { SettingsSection } from "./SettingsSection";
import { BellRing, HandCoins, WalletCards, MessageSquare } from "lucide-react";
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
  const dayText = (value: number[] | string) =>
    Array.isArray(value) ? value.join("، ") : value;
  return (
    <>
      <SettingsSection
        title="بخشودگی مستقل دیرکرد"
        description="فعال‌سازی، سقف بخشودگی و روند تأیید"
        icon={HandCoins}
      >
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
          بخشودگی، دریافت وجه محسوب نمی‌شود. هر بخشودگی و برگشت آن سند مستقل
          دارد.
        </p>
      </SettingsSection>
      <SettingsSection
        title="تسویه زودتر از موعد"
        description="تخفیف سود آینده، بخشودگی و تأیید تسویه"
        icon={WalletCards}
      >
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
      </SettingsSection>
      <SettingsSection
        title="زمان‌بندی پیامک"
        description="فعال‌سازی ارسال، روزهای یادآوری، ساعت و تعداد پیام‌ها"
        icon={BellRing}
      >
        <div className="service-badges">
          <Badge tone={data.services.sms.configured ? "success" : "warning"}>
            {data.services.sms.configured
              ? data.services.sms.simulation
                ? "حالت آزمایشی؛ بدون ارسال واقعی"
                : "سرویس پیکربندی شده"
              : "سرویس پیامک در env تنظیم نشده"}
          </Badge>
        </div>
        <div className="form-grid three">
          <Select
            label="ارسال پیامک"
            value={String(form.smsEnabled)}
            onChange={(v) => update("smsEnabled", v === "true")}
            options={{ true: "فعال", false: "غیرفعال" }}
          />
          <Select
            label="یادآوری خودکار اقساط"
            value={String(form.smsAutomaticReminders)}
            onChange={(v) => update("smsAutomaticReminders", v === "true")}
            options={{ true: "فعال", false: "غیرفعال" }}
          />
          <Select
            label="پیامک تأیید ثبت دریافت"
            value={String(form.smsPaymentConfirmation)}
            onChange={(v) => update("smsPaymentConfirmation", v === "true")}
            options={{ true: "فعال", false: "غیرفعال" }}
          />
        </div>
        <div className="notice blue">
          {form.smsEnabled && form.smsAutomaticReminders
            ? "یادآوری خودکار سررسید و دیرکرد فعال است و طبق برنامه زیر ارسال می‌شود."
            : "یادآوری خودکار اقساط متوقف است؛ برای اجرای آن، ارسال پیامک و یادآوری خودکار باید هر دو فعال باشند."}{" "}
          خاموش کردن یادآوری خودکار، ارسال دستی را قطع نمی‌کند. پیامک تأیید
          پرداخت تنظیم مستقل دارد. یادآوری‌های خودکار در صف نیز تا فعال‌سازی
          دوباره ارسال نمی‌شوند؛ روزهای گذشته جبران نمی‌شوند.
        </div>
        <fieldset
          className="sms-schedule-fields"
          disabled={!form.smsAutomaticReminders}
        >
          <legend>روزها و زمان ارسال خودکار</legend>
          <div className="form-grid three">
            <Field
              label="روزهای یادآوری پیش از سررسید"
              value={dayText(form.smsReminderDays)}
              onChange={(v) => update("smsReminderDays", v)}
              placeholder="۵، ۳، ۱، ۰"
              hint="۰ یعنی روز سررسید؛ خالی یعنی غیرفعال. بازه مجاز: ۰ تا ۶۰ روز."
            />
            <Select
              label="روش یادآوری دیرکرد"
              value={form.smsOverdueMode}
              onChange={(v) => update("smsOverdueMode", v)}
              options={{
                DAYS: "روزهای مشخص پس از سررسید",
                INTERVAL: "تکرار با فاصله ثابت",
              }}
            />
            {form.smsOverdueMode === "DAYS" ? (
              <Field
                label="روزهای ارسال پس از سررسید"
                value={dayText(form.smsOverdueDays)}
                onChange={(v) => update("smsOverdueDays", v)}
                placeholder="۱، ۲، ۳، ۷، ۱۴"
                hint="مثلاً ۱، ۲، ۳ یعنی روز اول، دوم و سوم دیرکرد. خالی یعنی غیرفعال."
              />
            ) : (
              <Field
                label="تکرار یادآوری دیرکرد هر چند روز"
                type="number"
                min={1}
                max={365}
                value={form.smsOverdueEveryDays}
                onChange={(v) => update("smsOverdueEveryDays", Number(v))}
              />
            )}
            <Field
              label="سقف تعداد یادآوری خودکار هر قسط"
              type="number"
              min={0}
              max={1000}
              value={form.smsMaxReminders}
              onChange={(v) => update("smsMaxReminders", Number(v))}
              hint="مجموع پیام‌های قبل و بعد از سررسید؛ ۰ یعنی بدون سقف."
            />
            <Field
              label="ساعت آغاز یادآوری به وقت تهران"
              type="number"
              min={7}
              max={21}
              value={form.smsHour}
              onChange={(v) => update("smsHour", Number(v))}
            />
            <Field
              label="دقیقه ارسال"
              type="number"
              min={0}
              max={59}
              value={form.smsMinute}
              onChange={(v) => update("smsMinute", Number(v))}
            />
          </div>
        </fieldset>
        <div className="notice blue">
          ارسال واقعی فقط بین ۰۷:۰۰ و ۲۱:۵۹ تهران انجام می‌شود. «لغو۱۱» خودکار
          در انتهای تمام پیام‌ها قرار می‌گیرد. زمان‌های قدیمی خارج از این بازه
          به ۰۷:۰۰ یا ۲۱:۵۹ محدود می‌شوند. بررسی پشتیبانی برای ارسال گروهی ممکن
          است زمان تحویل را افزایش دهد.
        </div>
        <div className="notice blue">
          زمان‌بندی برای هر قسط پرداخت‌نشده جداگانه اجرا می‌شود؛ هر روز حداکثر
          یک یادآوری خودکار برای همان قسط ارسال می‌شود. روزهای دیرکرد از تاریخ
          سررسید محاسبه می‌شوند و به مهلت جریمه وابسته نیستند. پس از تسویه،
          یادآوری متوقف می‌شود. پیام‌های لغوشده یا کنارگذاشته‌شده در سقف تعداد
          حساب نمی‌شوند؛ پیام ناموفق یا با نتیجه نامشخص حساب می‌شود. ارسال دستی
          و تأیید پرداخت سقف جداگانه ندارند. تغییر سقف، پیام‌های قبلاً صف‌شده را
          لغو نمی‌کند.
        </div>
      </SettingsSection>
      <SettingsSection
        title="متن پیامک‌ها"
        description="ویرایش متن یادآوری سررسید، دیرکرد و تأیید پرداخت"
        icon={MessageSquare}
      >
        <p className="help-text">
          متغیرهای متن:{" "}
          {
            "{name}، {loan}، {installment}، {amount}، {dueDate}، {lateDays}، {receipt}، {organization}، {dueStatus}"
          }
          . متغیر {"{dueStatus}"} با توجه به زمان ارسال، «سررسید می‌شود» یا
          «سررسید شده است» خواهد بود. برنامه پس از ساعت تعیین‌شده به وقت تهران
          ارسال می‌کند؛ روزهای ازدست‌رفته در روز بعد جبران نمی‌شوند.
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
      </SettingsSection>
    </>
  );
}
