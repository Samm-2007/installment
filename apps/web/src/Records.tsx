import { useEffect, useState } from "react";
import {
  Archive,
  Download,
  FileText,
  Paperclip,
  Printer,
  RefreshCw,
  Upload,
} from "lucide-react";
import { today, toJalali } from "@mehran/domain";
import { useApp } from "./state";
import { api, documentLabels, download, fa, money, upload } from "./lib";
import {
  Badge,
  Button,
  Empty,
  Field,
  Modal,
  SearchBox,
  Table,
  TextArea,
} from "./ui";
import type { BusinessDocument } from "./types";
const fieldLabels: Record<string, string> = {
  principal: "اصل مبلغ",
  annualRate: "سود سالانه",
  penaltyRate: "دیرکرد ماهانه",
  count: "تعداد اقساط",
  firstDue: "اولین سررسید",
  issuedOn: "تاریخ صدور",
  revision: "نسخه وام",
  notes: "توضیحات",
  fullName: "نام",
  phone: "همراه",
  nationalId: "کد ملی",
  address: "نشانی",
  guarantor: "ضامن",
  remaining: "مانده کل",
  remainingBase: "مانده بدون دیرکرد",
  paid: "دریافتی اقساط",
  paidPenalty: "دیرکرد دریافت‌شده",
  waivedPenalty: "دیرکرد بخشوده",
  interestRebate: "تخفیف سود",
  method: "نوع دریافت",
  reference: "شماره پیگیری",
  amount: "مبلغ",
  note: "شرح",
  status: "وضعیت",
  organization: "نام مجموعه",
  receiptNote: "متن رسید",
  filename: "نام فایل",
  description: "توضیح مدرک",
  contactType: "روش پیگیری",
  outcome: "نتیجه پیگیری",
  promisedOn: "تاریخ وعده پرداخت",
  promisedAmount: "مبلغ وعده پرداخت",
  nextOn: "موعد پیگیری بعدی",
  changeReason: "علت اصلاح",
  waiverEnabled: "فعال بودن بخشودگی",
  waiverMaxPercent: "سقف درصد بخشودگی",
  waiverApprovalRequired: "تأیید بخشودگی در کارتابل",
  settlementEnabled: "فعال بودن تسویه زودهنگام",
  settlementRebatePercent: "درصد تخفیف سود آینده",
  settlementPenaltyWaiverPercent: "درصد بخشودگی در تسویه",
  settlementApprovalRequired: "تأیید تسویه در کارتابل",
  smsEnabled: "فعال بودن پیامک",
  smsAutomaticReminders: "فعال بودن یادآوری خودکار اقساط",
  smsBeforeDays: "روزهای یادآوری پیش از سررسید",
  smsOverdueEveryDays: "فاصله یادآوری دیرکرد",
  smsHour: "ساعت یادآوری",
  smsMinute: "دقیقه یادآوری",
  smsReminderDays: "روزهای یادآوری پیش از سررسید",
  smsOverdueDays: "روزهای ارسال پس از سررسید",
  smsOverdueMode: "روش زمان‌بندی دیرکرد",
  smsMaxReminders: "سقف یادآوری خودکار هر قسط",
  smsPaymentConfirmation: "پیامک تأیید دریافت",
};
function summary(v: any) {
  if (!v || typeof v !== "object") return {};
  const result: Record<string, string> = {};
  for (const [k, label] of Object.entries(fieldLabels))
    if (v[k] != null) result[label] = String(v[k]);
  if (v.rows) result["تعداد ردیف جدول"] = String(v.rows.length);
  if (v.installments) result["تعداد ردیف جدول"] = String(v.installments.length);
  return result;
}
export function DocumentContent({ record: r }: { record: BusinessDocument }) {
  const before = summary(r.before),
    after = summary(r.after),
    keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return (
    <div className="print-document">
      <div className="document-heading">
        <div>
          <p>سند شماره {fa(r.number)}</p>
          <h1>{documentLabels[r.kind] ?? r.kind}</h1>
        </div>
        <div>
          <b>{fa(toJalali(r.createdAt))}</b>
          <p>{r.actorName}</p>
        </div>
      </div>
      <p>
        <b>علت / شرح:</b> {r.reason || "ثبت عملیات سامانه"}
      </p>
      {keys.length > 0 && (
        <Table headers={["عنوان", "قبل از تغییر", "پس از تغییر"]}>
          {keys.map((k) => (
            <tr key={k}>
              <td>{k}</td>
              <td className="wrap-cell">{before[k] ?? "—"}</td>
              <td className="wrap-cell">{after[k] ?? "—"}</td>
            </tr>
          ))}
        </Table>
      )}
      {r.kind === "DUE_DATES_CHANGED" &&
        Array.isArray(r.before) &&
        Array.isArray(r.after) && (
          <Table
            headers={[
              "قسط",
              "سررسید قبلی",
              "سررسید جدید",
              "دیرکرد حفظ‌شده (ریال)",
            ]}
          >
            {r.after.map((row: any, index: number) => {
              const before = r.before.find((item: any) => item.id === row.id);
              if (!before || before.dueDate === row.dueDate) return null;
              return (
                <tr key={row.id}>
                  <td>{fa(index + 1)}</td>
                  <td>{fa(toJalali(before.dueDate))}</td>
                  <td>{fa(toJalali(row.dueDate))}</td>
                  <td>{money(row.penalty)}</td>
                </tr>
              );
            })}
          </Table>
        )}
      {r.details?.quote && (
        <div className="notice blue">
          مبلغ سند:{" "}
          {money(r.details.quote.amount ?? r.details.quote.gross ?? 0)} ریال
          {r.details.quote.interestRebate != null && (
            <> · تخفیف سود: {money(r.details.quote.interestRebate)} ریال</>
          )}
          {r.details.quote.penaltyWaiver != null && (
            <> · بخشودگی دیرکرد: {money(r.details.quote.penaltyWaiver)} ریال</>
          )}
        </div>
      )}
      <p className="receipt-note">
        این سند سابقه ثبت‌شده عملیات است. اصلاح آن با سند جدید انجام می‌شود و
        نسخه قبلی باقی می‌ماند.
      </p>
    </div>
  );
}
export function DocumentModal({ record }: { record: BusinessDocument }) {
  const { close, print } = useApp();
  return (
    <Modal title={"سند شماره " + fa(record.number)} wide onClose={close}>
      <DocumentContent record={record} />
      <details className="raw-details">
        <summary>جزئیات کامل ثبت‌شده سند</summary>
        <pre dir="ltr">
          {JSON.stringify(
            {
              before: record.before,
              after: record.after,
              details: record.details,
            },
            null,
            2,
          )}
        </pre>
      </details>
      <div className="form-actions">
        <Button
          tone="primary"
          onClick={() => print(<DocumentContent record={record} />)}
        >
          <Printer size={16} />
          چاپ سند
        </Button>
        <Button
          onClick={() =>
            download(
              `document-${record.number}.json`,
              JSON.stringify(record, null, 2),
              "application/json",
            )
          }
        >
          <Download size={16} />
          فایل سند
        </Button>
        <Button onClick={close}>بستن</Button>
      </div>
    </Modal>
  );
}
export function Documents({
  loanId,
  memberId,
}: {
  loanId?: string;
  memberId?: string;
}) {
  const { modal } = useApp();
  const [rows, setRows] = useState<BusinessDocument[]>([]),
    [search, setSearch] = useState(""),
    [error, setError] = useState("");
  const load = () =>
    api<BusinessDocument[]>(
      "/documents" +
        (loanId
          ? "?loanId=" + loanId
          : memberId
            ? "?memberId=" + memberId
            : ""),
    )
      .then(setRows)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, [loanId, memberId]);
  const visible = rows.filter((r) =>
    [String(r.number), documentLabels[r.kind] ?? r.kind, r.reason, r.actorName]
      .join(" ")
      .includes(search),
  );
  return (
    <div>
      <div className="section-heading">
        <div>
          <h3>اسناد و تاریخچه تغییرات</h3>
          <p>هر اصلاح، بخشودگی، دریافت و تغییر سررسید، سند مستقل دارد.</p>
        </div>
        <Button onClick={() => void load()}>
          <RefreshCw size={15} />
          به‌روزرسانی
        </Button>
      </div>
      <SearchBox
        value={search}
        onChange={setSearch}
        placeholder="جستجوی شماره سند، شرح یا ثبت‌کننده"
      />
      {error && <p className="notice danger">{error}</p>}
      <div className="record-space">
        {visible.length ? (
          <Table
            headers={["سند", "تاریخ", "عملیات", "ثبت‌کننده", "شرح", "مشاهده"]}
          >
            {visible.map((r) => (
              <tr key={r.id}>
                <td>{fa(r.number)}</td>
                <td className="digits">{fa(toJalali(r.createdAt))}</td>
                <td>{documentLabels[r.kind] ?? r.kind}</td>
                <td>{r.actorName}</td>
                <td className="wrap-cell">{r.reason || "—"}</td>
                <td>
                  <Button onClick={() => modal(<DocumentModal record={r} />)}>
                    <FileText size={15} />
                    سند
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>هنوز سندی ثبت نشده است.</Empty>
        )}
      </div>
    </div>
  );
}
function ArchiveAttachment({ id, onDone }: { id: string; onDone: () => void }) {
  const { run, close, busy } = useApp();
  const [reason, setReason] = useState("");
  return (
    <Modal title="بایگانی مدرک" onClose={close}>
      <div className="notice blue">
        فایل از ذخیره‌ساز حذف نمی‌شود و در سوابق قابل دریافت می‌ماند.
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api("/attachments/" + id + "/archive", { reason });
            onDone();
          }, "سند بایگانی مدرک ثبت شد");
        }}
      >
        <TextArea
          label="علت بایگانی مدرک"
          value={reason}
          onChange={setReason}
          required
        />
        <div className="form-actions">
          <Button type="submit" disabled={busy}>
            ثبت سند بایگانی
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function Attachments({
  entityType,
  entityId,
}: {
  entityType: string;
  entityId: string;
}) {
  const { data, run, busy, modal } = useApp();
  const [rows, setRows] = useState<any[]>([]),
    [file, setFile] = useState<File | null>(null),
    [description, setDescription] = useState(""),
    [error, setError] = useState("");
  const load = () =>
    api<any[]>(`/attachments?entityType=${entityType}&entityId=${entityId}`)
      .then(setRows)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, [entityType, entityId]);
  const ready = data.services.storage.configured;
  return (
    <div>
      <div className="section-heading">
        <div>
          <h3>
            <Paperclip size={18} />
            مدارک و پیوست‌ها
          </h3>
          <p>قرارداد، ضمانت و رسید بانکی؛ مدارک قبلی حذف نمی‌شوند.</p>
        </div>
        <Badge tone={ready ? "success" : "warning"}>
          {ready ? "ذخیره‌ساز پیکربندی شده" : "ذخیره‌ساز تنظیم نشده"}
        </Badge>
      </div>
      {!ready && (
        <div className="notice warning">
          بارگذاری پس از تنظیم مشخصات ذخیره‌ساز مدارک در env فعال می‌شود.
        </div>
      )}
      <form
        className="attachment-upload"
        onSubmit={(e) => {
          e.preventDefault();
          if (!file) return;
          const form = new FormData();
          form.set("file", file);
          form.set("entityType", entityType);
          form.set("entityId", entityId);
          form.set("description", description);
          void run(
            async () => {
              await upload("/attachments", form);
              setFile(null);
              setDescription("");
              await load();
            },
            "مدرک بارگذاری و سند آن ثبت شد",
            false,
          );
        }}
      >
        <label className="field">
          <span>انتخاب فایل</span>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx"
            disabled={!ready}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <small>
            PDF، تصویر، Word یا Excel · حداکثر{" "}
            {fa(data.services.storage.maxBytes / 1024 / 1024)} مگابایت
          </small>
        </label>
        <Field label="شرح مدرک" value={description} onChange={setDescription} />
        <Button type="submit" tone="primary" disabled={!file || !ready || busy}>
          <Upload size={16} />
          بارگذاری مدرک
        </Button>
      </form>
      {error && <div className="notice danger">{error}</div>}
      {rows.length ? (
        <Table headers={["مدرک", "شرح", "حجم", "ثبت‌کننده", "وضعیت", "دریافت"]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="wrap-cell">{r.filename}</td>
              <td className="wrap-cell">{r.description || "—"}</td>
              <td>{fa(Math.ceil(r.size / 1024))} KB</td>
              <td>{r.actorName}</td>
              <td>
                <Badge
                  tone={
                    r.archivedAt
                      ? "neutral"
                      : r.status === "READY"
                        ? "success"
                        : r.status === "FAILED"
                          ? "danger"
                          : "warning"
                  }
                >
                  {r.archivedAt
                    ? "بایگانی"
                    : r.status === "READY"
                      ? "آماده"
                      : r.status === "FAILED"
                        ? "ناموفق"
                        : "در حال بارگذاری"}
                </Badge>
              </td>
              <td>
                <div className="row-actions">
                  {r.status === "READY" && (
                    <a
                      className="button"
                      href={"/api/attachments/" + r.id + "/download"}
                    >
                      <Download size={15} />
                      دریافت
                    </a>
                  )}
                  {data.user.role === "ADMIN" && !r.archivedAt && (
                    <Button
                      onClick={() =>
                        modal(
                          <ArchiveAttachment
                            id={r.id}
                            onDone={() => void load()}
                          />,
                        )
                      }
                    >
                      <Archive size={15} />
                      بایگانی
                    </Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>مدرکی به این پرونده پیوست نشده است.</Empty>
      )}
    </div>
  );
}
export function ArchivePage() {
  const { run, modal, close } = useApp();
  const [items, setItems] = useState<any>({ members: [], loans: [] });
  const load = () => api("/archive").then(setItems);
  useEffect(() => {
    void load();
  }, []);
  function Restore({ type, item }: { type: string; item: any }) {
    const [reason, setReason] = useState("");
    return (
      <Modal title="بازیابی از بایگانی" onClose={close}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api(`/archive/${type}/${item.id}/restore`, { reason });
              await load();
            }, "سند بازیابی ثبت شد");
          }}
        >
          <TextArea
            label="علت بازیابی"
            value={reason}
            onChange={setReason}
            required
          />
          <div className="form-actions">
            <Button type="submit" tone="primary">
              ثبت سند و بازیابی
            </Button>
          </div>
        </form>
      </Modal>
    );
  }
  return (
    <div>
      <h3>پرونده‌های بایگانی‌شده</h3>
      <p className="help-text">
        بایگانی، حذف اطلاعات نیست؛ بازیابی با ثبت سند انجام می‌شود.
      </p>
      {["members", "loans"].map((type) => (
        <section key={type} className="record-space">
          <h3>{type === "members" ? "افراد" : "وام‌ها"}</h3>
          {items[type].length ? (
            <Table headers={["پرونده", "زمان بایگانی", "عملیات"]}>
              {items[type].map((r: any) => (
                <tr key={r.id}>
                  <td>
                    {type === "members"
                      ? r.fullName
                      : `وام ${fa(r.externalId ?? r.number)} — ${r.member.fullName}`}
                  </td>
                  <td>{fa(toJalali(r.deletedAt))}</td>
                  <td>
                    <Button
                      onClick={() => modal(<Restore type={type} item={r} />)}
                    >
                      بازیابی
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty>پرونده‌ای در بایگانی نیست.</Empty>
          )}
        </section>
      ))}
    </div>
  );
}
