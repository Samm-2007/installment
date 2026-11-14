import { useEffect, useState } from "react";
import {
  Check,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from "lucide-react";
import { useApp } from "./state";
import { api, csv, fa, upload } from "./lib";
import { Badge, Button, Empty, Modal, Select, Table, TextArea } from "./ui";
const kinds = {
  MEMBERS: "افراد",
  LOANS: "وام‌ها",
  INSTALLMENTS: "جدول اقساط اختصاصی",
  PAYMENTS: "دریافت‌های قبلی",
};
export function ImportWizard({
  initialKind = "MEMBERS",
}: {
  initialKind?: string;
}) {
  const { run, busy, close } = useApp();
  const [kind, setKind] = useState(initialKind),
    [file, setFile] = useState<File | null>(null),
    [batch, setBatch] = useState<any>(null),
    [mapping, setMapping] = useState<Record<string, string>>({}),
    [mode, setMode] = useState("SKIP"),
    [reason, setReason] = useState(""),
    [dirty, setDirty] = useState(false),
    [history, setHistory] = useState<any[]>([]),
    [tab, setTab] = useState("new");
  const select = (b: any) => {
    setBatch(b);
    setMapping(b.mapping);
    setKind(b.kind);
    setMode(b.mode);
    setReason(b.reason);
    setDirty(false);
    setTab("new");
  };
  useEffect(() => {
    void api<any[]>("/imports").then(setHistory);
  }, []);
  const refreshHistory = () => api<any[]>("/imports").then(setHistory);
  return (
    <Modal title="ورود اطلاعات از Excel و CSV" wide onClose={close}>
      <div className="segmented">
        <button
          className={tab === "new" ? "active" : ""}
          onClick={() => setTab("new")}
        >
          ورود اطلاعات
        </button>
        <button
          className={tab === "history" ? "active" : ""}
          onClick={() => {
            setTab("history");
            void refreshHistory();
          }}
        >
          فایل‌ها و سوابق ورود
        </button>
      </div>
      <div className="record-space">
        {tab === "history" ? (
          history.length ? (
            <Table
              headers={[
                "فایل",
                "نوع",
                "تعداد ردیف",
                "وضعیت",
                "ثبت‌کننده",
                "مشاهده",
              ]}
            >
              {history.map((b) => (
                <tr key={b.id}>
                  <td>{b.filename}</td>
                  <td>{kinds[b.kind as keyof typeof kinds]}</td>
                  <td>{fa(b.rowCount)}</td>
                  <td>
                    <Badge
                      tone={
                        b.status === "COMMITTED"
                          ? "success"
                          : b.status === "INVALID"
                            ? "danger"
                            : "neutral"
                      }
                    >
                      {b.status === "COMMITTED"
                        ? "اعمال‌شده"
                        : b.status === "INVALID"
                          ? "دارای خطا"
                          : b.status === "PREVIEWED"
                            ? "پیش‌نمایش آماده"
                            : "در حال آماده‌سازی"}
                    </Badge>
                  </td>
                  <td>{b.actorName}</td>
                  <td>
                    <Button onClick={() => select(b)}>باز کردن</Button>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty>فایل ورودی ثبت نشده است.</Empty>
          )
        ) : (
          <>
            <div className="notice blue">
              ابتدا فایل را انتخاب کنید، ستون‌ها را تطبیق دهید و پیش‌نمایش
              بگیرید. اعمال نهایی اتمیک است؛ با خطای هر ردیف، هیچ بخشی از فایل
              ثبت نمی‌شود. فایل اصلی و سند ورود نگهداری می‌شوند.
            </div>
            {!batch ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!file) return;
                  const f = new FormData();
                  f.set("kind", kind);
                  f.set("file", file);
                  void run(
                    async () => select(await upload("/imports", f)),
                    "فایل برای بررسی آماده شد",
                    false,
                  );
                }}
              >
                <Select
                  label="نوع اطلاعات فایل"
                  value={kind}
                  onChange={setKind}
                  options={kinds}
                />
                <div className="row-actions">
                  <a className="button" href={"/api/imports/template/" + kind}>
                    <Download size={16} />
                    دریافت فایل نمونه Excel
                  </a>
                </div>
                <label className="field record-space">
                  <span>فایل Excel یا CSV</span>
                  <input
                    type="file"
                    accept=".xlsx,.csv"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    required
                  />
                  <small>
                    حداکثر ۵ مگابایت و ۱۰۰۰ ردیف؛ برای ورود از فایل نمونه
                    استفاده کنید یا ستون‌ها را در مرحله بعد تطبیق دهید.
                  </small>
                </label>
                <div className="form-actions">
                  <Button tone="primary" type="submit" disabled={busy || !file}>
                    <Upload size={16} />
                    بارگذاری و بررسی ستون‌ها
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <div className="section-heading">
                  <div>
                    <h3>{batch.filename}</h3>
                    <p>
                      {kinds[batch.kind as keyof typeof kinds]} ·{" "}
                      {fa(batch.rowCount)} ردیف
                    </p>
                  </div>
                  <div className="row-actions">
                    <a
                      className="button"
                      href={"/api/imports/" + batch.id + "/source"}
                    >
                      فایل اصلی
                    </a>
                    <Button
                      onClick={() => {
                        setBatch(null);
                        setFile(null);
                      }}
                    >
                      انتخاب فایل دیگر
                    </Button>
                  </div>
                </div>
                {batch.status !== "COMMITTED" && (
                  <>
                    <div className="form-grid three">
                      {batch.fields.map((f: any) => (
                        <Select
                          key={f.key}
                          label={f.label + (f.required ? " *" : "")}
                          value={mapping[f.key] ?? ""}
                          onChange={(v) => {
                            setMapping({ ...mapping, [f.key]: v });
                            setDirty(true);
                          }}
                          options={{
                            "": f.required
                              ? "ستون را انتخاب کنید"
                              : "وارد نشود",
                            ...Object.fromEntries(
                              batch.columns.map((c: string) => [c, c]),
                            ),
                          }}
                        />
                      ))}
                    </div>
                    <Select
                      label="برخورد با اطلاعات موجود"
                      value={mode}
                      onChange={(v) => {
                        setMode(v);
                        setDirty(true);
                      }}
                      options={{
                        SKIP: "رد کردن موارد موجود؛ بدون تغییر رکورد قبلی",
                        UPDATE: "به‌روزرسانی صریح با سند قبل و بعد",
                      }}
                    />
                    <TextArea
                      label="شرح و علت ورود / به‌روزرسانی"
                      value={reason}
                      onChange={(v) => {
                        setReason(v);
                        setDirty(true);
                      }}
                      required={mode === "UPDATE" || kind === "INSTALLMENTS"}
                    />
                    <p className="help-text">
                      جدول اختصاصی اقساط نسخه جدید می‌سازد؛ وام دارای دریافت
                      فعال بازنویسی نمی‌شود. دریافت‌های تاریخی به ترتیب تاریخ
                      اعمال می‌شوند و پیامک تأیید برای آن‌ها ارسال نمی‌شود.
                    </p>
                    <div className="form-actions">
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void run(
                            async () => {
                              const b = await api(
                                "/imports/" + batch.id + "/preview",
                                { mapping, mode, reason },
                              );
                              select(b);
                            },
                            "پیش‌نمایش ورود آماده شد",
                            false,
                          )
                        }
                      >
                        <RefreshCw size={16} />
                        اعتبارسنجی و پیش‌نمایش
                      </Button>
                      <Button
                        tone="success"
                        disabled={
                          busy ||
                          dirty ||
                          batch.status !== "PREVIEWED" ||
                          batch.preview?.errors > 0
                        }
                        onClick={() =>
                          void run(
                            async () => {
                              select(
                                await api(
                                  "/imports/" + batch.id + "/commit",
                                  {},
                                ),
                              );
                              await refreshHistory();
                            },
                            "اطلاعات و سند ورود ثبت شد",
                            false,
                          )
                        }
                      >
                        <Check size={16} />
                        تأیید و اعمال نهایی
                      </Button>
                    </div>
                  </>
                )}
                {(batch.status === "COMMITTED" || batch.preview?.rows) && (
                  <div className="record-space">
                    <div className="import-counts">
                      {[
                        ["ساخته‌شده", "created"],
                        ["ویرایش‌شده", "updated"],
                        ["ردشده بدون تغییر", "skipped"],
                        ["خطادار", "errors"],
                      ].map(([label, k]) => (
                        <Badge
                          key={k}
                          tone={
                            k === "errors" && batch.preview?.errors
                              ? "danger"
                              : "blue"
                          }
                        >
                          {label}:{" "}
                          {fa(
                            (batch.status === "COMMITTED"
                              ? batch.result
                              : batch.preview)?.[k] ?? 0,
                          )}
                        </Badge>
                      ))}
                    </div>
                    {batch.status === "COMMITTED" && (
                      <div className="notice blue">
                        این فایل اعمال شده است و دوباره اعمال نمی‌شود. برای
                        اصلاح، فایل جدید و سند جدید ثبت کنید.
                      </div>
                    )}
                    <Button
                      onClick={() => {
                        const r = (
                          batch.status === "COMMITTED"
                            ? batch.result
                            : batch.preview
                        ).rows;
                        csv(
                          "import-report.csv",
                          ["ردیف", "نتیجه", "شناسه", "خطا"],
                          r.map((x: any) => [
                            x.row,
                            x.action,
                            x.label ?? "",
                            x.error ?? "",
                          ]),
                        );
                      }}
                    >
                      <Download size={16} />
                      گزارش نتیجه
                    </Button>
                    <div className="record-space">
                      <Table headers={["ردیف فایل", "عملیات", "پرونده", "خطا"]}>
                        {(batch.status === "COMMITTED"
                          ? batch.result
                          : batch.preview
                        ).rows
                          .slice(0, 200)
                          .map((r: any) => (
                            <tr key={r.row}>
                              <td>{fa(r.row)}</td>
                              <td>
                                {
                                  (
                                    {
                                      CREATE: "ثبت جدید",
                                      UPDATE: "ویرایش با سند",
                                      SKIP: "بدون تغییر",
                                      ERROR: "خطا",
                                    } as any
                                  )[r.action]
                                }
                              </td>
                              <td>{r.label || "—"}</td>
                              <td className="wrap-cell danger-text">
                                {r.error || "—"}
                              </td>
                            </tr>
                          ))}
                      </Table>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
