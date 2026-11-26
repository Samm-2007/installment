import { Attachments, Documents } from "./Records";
import { ImportWizard } from "./Imports";
import { MemberReport, MemberReportButton } from "./MemberReport";
import { useState } from "react";
import { digits, Decimal } from "@mehran/domain";
import {
  Plus,
  UserRound,
  Phone,
  MapPin,
  Pencil,
  Trash2,
  Wallet,
  ArrowLeft,
} from "lucide-react";
import { useApp } from "./state";
import { api, fa, money, raw } from "./lib";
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
import type { Member } from "./types";
export function MemberForm({ member }: { member?: Member }) {
  const { run, close, busy } = useApp();
  const [form, set] = useState({
    fullName: member?.fullName ?? "",
    nationalId: member?.nationalId ?? "",
    phone: member?.phone ?? "",
    address: member?.address ?? "",
    guarantor: member?.guarantor ?? "",
    notes: member?.notes ?? "",
    reason: "",
  });
  const update = (k: keyof typeof form, v: string) => set({ ...form, [k]: v });
  return (
    <Modal
      title={member ? "ویرایش مشخصات فرد" : "ثبت فرد جدید"}
      onClose={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () =>
              api(
                member ? "/members/" + member.id : "/members",
                form,
                member ? "PATCH" : "POST",
              ),
            "مشخصات فرد ذخیره شد",
          );
        }}
      >
        <div className="form-grid">
          <Field
            label="نام و نام خانوادگی"
            value={form.fullName}
            onChange={(v) => update("fullName", v)}
            required
          />
          <Field
            label="تلفن همراه"
            type="tel"
            value={form.phone}
            onChange={(v) => update("phone", raw(v))}
            placeholder="09120000000"
            required
          />
          <Field
            label="کد ملی"
            type="tel"
            value={form.nationalId}
            onChange={(v) => update("nationalId", raw(v))}
            hint="اختیاری؛ ۱۰ رقم"
          />
          <Field
            label="مشخصات ضامن"
            value={form.guarantor}
            onChange={(v) => update("guarantor", v)}
          />
        </div>
        <TextArea
          label="نشانی"
          value={form.address}
          onChange={(v) => update("address", v)}
        />
        <TextArea
          label="یادداشت پرونده"
          value={form.notes}
          onChange={(v) => update("notes", v)}
        />
        {member && (
          <TextArea
            label="علت اصلاح مشخصات فرد"
            value={form.reason}
            onChange={(v) => update("reason", v)}
            required
          />
        )}
        <div className="form-actions">
          <Button type="submit" disabled={busy} tone="primary">
            ذخیره مشخصات
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
export function RequestForm({
  kind,
  targetId,
  label,
}: {
  kind: string;
  targetId: string;
  label: string;
}) {
  const { run, close, busy } = useApp();
  const [reason, set] = useState("");
  const title =
    kind === "VOID_PAYMENT" ? "درخواست لغو دریافت" : "درخواست بایگانی";
  return (
    <Modal title={title} onClose={close}>
      <div className="notice warning">
        {label}
        <br />
        این درخواست پس از بررسی مدیر اعمال می‌شود و سابقه آن باقی می‌ماند.
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () => api("/requests", { kind, targetId, reason }),
            "درخواست به کارتابل ارسال شد",
          );
        }}
      >
        <TextArea label="علت درخواست" value={reason} onChange={set} required />
        <div className="form-actions">
          <Button type="submit" tone="danger" disabled={busy}>
            ارسال درخواست
          </Button>
          <Button onClick={close}>انصراف</Button>
        </div>
      </form>
    </Modal>
  );
}
export function Members() {
  const { data, modal, go } = useApp();
  const [search, setSearch] = useState(""),
    [selected, setSelected] = useState<string | null>(null);
  const members = data.members.filter((m) =>
    [m.fullName, m.nationalId, m.phone].join(" ").includes(digits(search)),
  );
  const member = data.members.find((m) => m.id === selected);
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>افراد</h2>
          <p>مشخصات اعضا و دفترچه‌های اقساط آن‌ها</p>
        </div>
        <div className="row-actions">
          {data.user.role === "ADMIN" && (
            <Button
              onClick={() => modal(<ImportWizard initialKind="MEMBERS" />)}
            >
              ورود از Excel / CSV
            </Button>
          )}
          <Button tone="primary" onClick={() => modal(<MemberForm />)}>
            <Plus size={18} />
            ثبت فرد جدید
          </Button>
        </div>
      </div>
      <div className="panel">
        <div className="toolbar">
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="جستجوی نام، کد ملی یا شماره همراه"
          />
          <Badge>{fa(members.length)} نفر</Badge>
        </div>
        {members.length ? (
          <Table
            headers={[
              "نام و نام خانوادگی",
              "کد ملی",
              "شماره همراه",
              "تعداد وام",
              "مانده بدهی با دیرکرد",
              "عملیات",
            ]}
          >
            {members.map((m) => {
              const loans = data.loans.filter((l) => l.memberId === m.id),
                remaining = loans
                  .reduce((s, l) => s.plus(l.remaining), new Decimal(0))
                  .toFixed(0);
              return (
                <tr key={m.id}>
                  <td>
                    <button
                      className="person-link"
                      onClick={() => setSelected(m.id)}
                    >
                      <span className="avatar small">{m.fullName[0]}</span>
                      <strong>{m.fullName}</strong>
                    </button>
                  </td>
                  <td className="digits">
                    {m.nationalId ? fa(m.nationalId) : "—"}
                  </td>
                  <td className="digits">{fa(m.phone)}</td>
                  <td>{fa(loans.length)}</td>
                  <td className="amount">
                    {money(remaining)} <small>ریال</small>
                  </td>
                  <td>
                    <div className="row-actions">
                      <Button onClick={() => setSelected(m.id)}>پرونده</Button>
                      <MemberReportButton member={m} />
                      <button
                        title="ویرایش فرد"
                        className="icon-button"
                        onClick={() => modal(<MemberForm member={m} />)}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        title="درخواست بایگانی فرد"
                        className="icon-button danger-text"
                        onClick={() =>
                          modal(
                            <RequestForm
                              kind="DELETE_MEMBER"
                              targetId={m.id}
                              label={m.fullName}
                            />,
                          )
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        ) : (
          <Empty
            action={
              <Button onClick={() => modal(<MemberForm />)}>
                ثبت اولین فرد
              </Button>
            }
          >
            فردی مطابق جستجو پیدا نشد.
          </Empty>
        )}
      </div>
      {member && (
        <div className="panel member-detail">
          <div className="section-heading">
            <h2>
              <UserRound size={22} />
              {member.fullName}
            </h2>
            <Button onClick={() => setSelected(null)}>بستن پرونده</Button>
          </div>
          <div className="member-meta">
            <span>
              <Phone size={16} />
              {fa(member.phone)}
            </span>
            <span>
              <MapPin size={16} />
              {member.address || "نشانی ثبت نشده"}
            </span>
            <span>ضامن: {member.guarantor || "—"}</span>
          </div>
          {member.notes && <p className="muted">{member.notes}</p>}
          <MemberReport member={member} />
          <div className="record-space">
            <Attachments entityType="MEMBER" entityId={member.id} />
          </div>
          <details className="record-space">
            <summary>اسناد پرونده فرد</summary>
            <Documents memberId={member.id} />
          </details>
          <h3>وام‌های این فرد</h3>
          {data.loans.filter((l) => l.memberId === member.id).length ? (
            <div className="member-loans">
              {data.loans
                .filter((l) => l.memberId === member.id)
                .map((l) => (
                  <button key={l.id} onClick={() => go("loans/" + l.id)}>
                    <Wallet size={20} />
                    <span>
                      وام شماره {fa(l.externalId ?? l.number)}
                      <small>مانده: {money(l.remaining)} ریال</small>
                    </span>
                    <ArrowLeft size={18} />
                  </button>
                ))}
            </div>
          ) : (
            <Empty>برای این فرد وامی ثبت نشده است.</Empty>
          )}
        </div>
      )}
    </>
  );
}
