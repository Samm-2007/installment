import { SettingsSection } from "./SettingsSection";
import { OperationalSettings } from "./OperationalSettings";
import { Documents, ArchivePage } from "./Records";
import { ImportWizard } from "./Imports";
import { useState } from "react";
import {
  Check,
  Building2,
  Calculator,
  Clock3,
  ReceiptText,
  Users,
  FolderArchive,
  Download,
  History,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { toJalali, ARREARS_LIMITS } from "@mehran/domain";
import { useApp } from "./state";
import { api, download, fa, methods, penalties } from "./lib";
import { Badge, Button, Field, Modal, Select, Table, TextArea } from "./ui";
function UserForm() {
  const { run, close, busy } = useApp();
  const [form, set] = useState({
    name: "",
    username: "",
    password: "",
    role: "OPERATOR",
  });
  return (
    <Modal title="ایجاد کاربر" onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => api("/users", form), "کاربر ایجاد شد");
        }}
      >
        <Field
          label="نام نمایشی"
          value={form.name}
          onChange={(v) => set({ ...form, name: v })}
          required
        />
        <Field
          label="نام کاربری"
          value={form.username}
          onChange={(v) => set({ ...form, username: v })}
          required
        />
        <Field
          label="رمز عبور"
          value={form.password}
          onChange={(v) => set({ ...form, password: v })}
          type="password"
          required
          hint="حداقل ۱۰ نویسه"
        />
        <Select
          label="سطح دسترسی"
          value={form.role}
          onChange={(v) => set({ ...form, role: v })}
          options={{
            OPERATOR: "اپراتور؛ ثبت و مشاهده",
            ADMIN: "مدیر؛ تنظیمات و تأیید درخواست‌ها",
          }}
        />
        <div className="form-actions">
          <Button type="submit" tone="primary" disabled={busy}>
            ایجاد کاربر
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
const actionLabels: Record<string, string> = {
  MEMBER_CREATED: "ثبت فرد",
  MEMBER_UPDATED: "ویرایش فرد",
  LOAN_CREATED: "ثبت وام",
  PAYMENT_CREATED: "ثبت دریافت",
  REQUEST_CREATED: "ثبت درخواست",
  REQUEST_APPROVED: "تأیید درخواست",
  REQUEST_REJECTED: "رد درخواست",
  SETTINGS_UPDATED: "تغییر تنظیمات",
  PASSWORD_CHANGED: "تغییر رمز",
  USER_STATUS_CHANGED: "تغییر وضعیت کاربر",
};
function AuditView({ rows }: { rows: any[] }) {
  const { close, data } = useApp();
  return (
    <Modal title="تاریخچه عملیات — ۲۰۰ رویداد آخر" wide onClose={close}>
      <Table headers={["تاریخ", "عملیات", "کاربر", "شناسه رکورد"]}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{fa(toJalali(r.createdAt))}</td>
            <td>{actionLabels[r.action] ?? r.action}</td>
            <td>
              {data.users.find((u) => u.id === r.userId)?.name ?? r.userId}
            </td>
            <td className="code">{r.targetId}</td>
          </tr>
        ))}
      </Table>
    </Modal>
  );
}
export function Settings() {
  const { data, run, busy, modal, close } = useApp();
  const [form, set] = useState({ ...data.settings });
  const update = (key: string, v: unknown) => set({ ...form, [key]: v });
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>تنظیمات دفترچه اقساط</h2>
          <p>برای دیدن و تغییر تنظیمات، روی عنوان بخش موردنظر کلیک کنید.</p>
        </div>
        <Badge tone="blue">
          <ShieldCheck size={14} />
          مدیر سیستم
        </Badge>
      </div>
      <form
        className="settings-form"
        onInvalidCapture={(event) => {
          // Reveal collapsed fields before the browser focuses a validation error.
          const section = (event.target as HTMLElement).closest("details");
          if (section) section.open = true;
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            async () => {
              const saved = await api("/settings", form, "PUT");
              set({ ...saved });
            },
            "تنظیمات ذخیره شد",
            false,
          );
        }}
      >
        <SettingsSection
          title="مشخصات مجموعه"
          description="نام صندوق و واحد نمایش مبالغ"
          icon={Building2}
        >
          <div className="form-grid">
            <Field
              label="نام مجموعه"
              value={form.organization}
              onChange={(v) => update("organization", v)}
              required
            />
            <Field
              label="واحد مبالغ"
              value="ریال؛ نمایش کمکی به تومان"
              disabled
            />
          </div>
        </SettingsSection>
        <SettingsSection
          title="پیش‌فرض وام و اقساط"
          description="روش محاسبه سود، نرخ سالانه و تعداد اقساط"
          icon={Calculator}
        >
          <div className="notice blue">
            <SlidersHorizontal size={19} />
            <span>
              نرخ سود، روش دیرکرد و مهلت جدید فقط برای وام‌هایی اعمال می‌شود که
              بعد از ذخیره تنظیمات ثبت می‌شوند. شرایط وام‌های قبلی حفظ می‌شود.
              دسته‌بندی معوقات و ترتیب تخصیص دریافت، تنظیمات عمومی هستند.
            </span>
          </div>

          <div className="form-grid three">
            <Select
              label="روش محاسبه سود"
              value={form.interestMethod}
              onChange={(v) => update("interestMethod", v)}
              options={methods}
            />
            <Field
              label="نرخ سود سالانه (درصد)"
              type="number"
              min={0}
              max={100}
              value={form.annualRate}
              onChange={(v) => update("annualRate", v)}
            />
            <Field
              label="تعداد اقساط پیش‌فرض"
              type="number"
              min={1}
              max={360}
              value={form.defaultCount}
              onChange={(v) => update("defaultCount", Number(v))}
            />
          </div>
          <p className="help-text">
            مانده کاهشی: نرخ ماهانه = نرخ سالانه ÷ ۱۲. سود ثابت: اصل مبلغ × نرخ
            سالانه × تعداد ماه ÷ ۱۲. سررسیدها ماهانه بر اساس تقویم شمسی هستند؛
            مبلغ قسط آخر برای بستن مانده گرد می‌شود.
          </p>
        </SettingsSection>
        <SettingsSection
          title="دیرکرد و دسته‌بندی معوقات"
          description="نرخ جریمه، مهلت پرداخت و ترتیب تخصیص دریافت"
          icon={Clock3}
        >
          <div className="form-grid three">
            <Field
              label="نرخ دیرکرد ماهانه (درصد)"
              type="number"
              min={0}
              max={100}
              value={form.penaltyRate}
              onChange={(v) => update("penaltyRate", v)}
            />
            <Select
              label="روش محاسبه دیرکرد"
              value={form.penaltyMode}
              onChange={(v) => update("penaltyMode", v)}
              options={penalties}
            />
            <Field
              label="مهلت بدون جریمه (روز)"
              type="number"
              min={0}
              max={365}
              value={form.graceDays}
              onChange={(v) => update("graceDays", Number(v))}
            />
            <Field
              label="شروع سررسید گذشته (روز)"
              value={ARREARS_LIMITS.pastDue}
              disabled
            />
            <Field
              label="شروع معوق (روز)"
              value={ARREARS_LIMITS.overdue}
              disabled
            />
            <Field
              label="شروع مشکوک‌الوصول (روز)"
              value={ARREARS_LIMITS.doubtful}
              disabled
            />
            <Select
              label="ترتیب تخصیص مبلغ دریافت"
              value={String(form.penaltyFirst)}
              onChange={(v) => update("penaltyFirst", v === "true")}
              options={{
                true: "ابتدا دیرکرد، سپس قسط",
                false: "ابتدا قسط، سپس دیرکرد",
              }}
            />
          </div>
          <div className="notice blue">
            دسته‌بندی ثابت اقساط پرداخت‌نشده: از ۱ تا ۵۹ روز پس از سررسید «پس از سررسید» (زرد)، از
            ۶۰ تا ۱۷۹ روز «سررسید گذشته»، از ۱۸۰ تا ۵۳۹ روز «معوق» و از ۵۴۰ روز
            «مشکوک‌الوصول» است. مبنا روزهای تقویمی از سررسید است؛ مهلت بدون
            جریمه و تغییر دستی روزهای جریمه این دسته‌بندی را تغییر نمی‌دهند.
          </div>
          <div className="formula-note">
            دیرکرد ساده = مانده قسط × نرخ ماهانه × روز تأخیر ÷ ۳۰
            <br />
            دیرکرد مرکب = (مانده قسط + دیرکرد قبلی) × (۱ + نرخ ماهانه) به توان
            (روز ÷ ۳۰)، منهای مانده قسط. دریافت‌ها در تاریخ خودشان از بدهی کم
            می‌شوند.
          </div>
          <label className="check-field">
            <input
              type="checkbox"
              checked={form.allowPenaltyOverride}
              onChange={(e) => update("allowPenaltyOverride", e.target.checked)}
            />
            اجازه تغییر دستی روز تأخیر در فرم پرداخت، با الزام ثبت علت
          </label>
        </SettingsSection>
        <OperationalSettings form={form} update={update} />
        <SettingsSection
          title="چاپ رسید"
          description="متنی که در پایین رسیدهای پرداخت چاپ می‌شود"
          icon={ReceiptText}
        >
          <TextArea
            label="متن پایین رسید"
            value={form.receiptNote}
            onChange={(v) => update("receiptNote", v)}
          />
        </SettingsSection>
        <div className="settings-save-bar">
          <p>
            با بستن بخش‌ها، ویرایش‌های شما حفظ می‌شود. در پایان تغییرات را ذخیره
            کنید.
          </p>
          <Button type="submit" tone="primary" disabled={busy}>
            <Check size={18} />
            ذخیره تنظیمات
          </Button>
        </div>
      </form>
      <SettingsSection
        title="کاربران و سطح دسترسی"
        description="افزودن کاربر و مدیریت دسترسی مدیر و اپراتور"
        icon={Users}
      >
        <div className="section-heading">
          <div>
            <h3>کاربران و سطح دسترسی</h3>
            <p>
              اپراتور دریافت‌ها را ثبت می‌کند؛ مدیر درخواست‌های حساس را بررسی
              می‌کند.
            </p>
          </div>
          <Button onClick={() => modal(<UserForm />)}>
            <Plus size={17} />
            کاربر جدید
          </Button>
        </div>
        <Table headers={["نام", "نام کاربری", "نقش", "وضعیت", "عملیات"]}>
          {data.users.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td className="code">{u.username}</td>
              <td>{u.role === "ADMIN" ? "مدیر" : "اپراتور"}</td>
              <td>
                <Badge tone={u.active ? "success" : "neutral"}>
                  {u.active ? "فعال" : "غیرفعال"}
                </Badge>
              </td>
              <td>
                {u.id === data.user.id ? (
                  <small className="muted">حساب شما</small>
                ) : (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () =>
                          api("/users/" + u.id, { active: !u.active }, "PATCH"),
                        "وضعیت کاربر تغییر کرد",
                        false,
                      )
                    }
                  >
                    {u.active ? "غیرفعال کردن" : "فعال کردن"}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </SettingsSection>
      <SettingsSection
        title="ورود اطلاعات، اسناد و بایگانی"
        description="ورود Excel، بررسی اسناد و بازیابی پرونده‌ها"
        icon={FolderArchive}
      >
        <div className="service-badges">
          <Badge
            tone={data.services.storage.configured ? "success" : "warning"}
          >
            {data.services.storage.configured
              ? "ذخیره‌ساز مدارک پیکربندی شده"
              : "ذخیره‌ساز مدارک پیکربندی نشده"}
          </Badge>
        </div>
        <div className="section-heading">
          <div>
            <h3>ورود اطلاعات، اسناد و بایگانی</h3>
            <p>فایل‌های اصلی و تاریخچه تمام اصلاحات باقی می‌مانند.</p>
          </div>
        </div>
        <div className="row-actions">
          <Button onClick={() => modal(<ImportWizard />)}>
            ورود از Excel / CSV
          </Button>
          <Button
            onClick={() =>
              modal(
                <Modal title="تمام اسناد و تغییرات" wide onClose={close}>
                  <Documents />
                </Modal>,
              )
            }
          >
            اسناد و تاریخچه کامل
          </Button>
          <Button
            onClick={() =>
              modal(
                <Modal title="بایگانی و بازیابی" wide onClose={close}>
                  <ArchivePage />
                </Modal>,
              )
            }
          >
            بایگانی و بازیابی پرونده‌ها
          </Button>
        </div>
      </SettingsSection>
      <SettingsSection
        title="سوابق و خروجی اطلاعات"
        description="تاریخچه عملیات و دریافت خروجی اطلاعات"
        icon={History}
      >
        <div className="section-heading">
          <div>
            <h3>سوابق و خروجی اطلاعات</h3>
            <p>
              خروجی اطلاعات جایگزین پشتیبان کامل پایگاه‌داده نیست؛ دستور بکاپ در
              راهنمای پروژه آمده است.
            </p>
          </div>
        </div>
        <div className="row-actions">
          <Button
            onClick={() =>
              void run(
                async () => {
                  const rows = await api("/audit");
                  modal(<AuditView rows={rows} />);
                },
                "تاریخچه دریافت شد",
                false,
              )
            }
          >
            <History size={17} />
            تاریخچه عملیات
          </Button>
          <Button
            onClick={() =>
              void run(
                async () => {
                  const json = await api("/backup");
                  download(
                    "installments-export.json",
                    JSON.stringify(json, null, 2),
                    "application/json",
                  );
                },
                "خروجی آماده شد",
                false,
              )
            }
          >
            <Download size={17} />
            خروجی JSON اطلاعات
          </Button>
        </div>
      </SettingsSection>
    </>
  );
}
