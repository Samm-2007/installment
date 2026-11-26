import { Download, FileText, Printer } from "lucide-react";
import { repaymentSummary, today, toJalali } from "@mehran/domain";
import { csv, fa, money } from "./lib";
import { useApp } from "./state";
import { Badge, Button, Empty, Modal, Table } from "./ui";
import type { Loan, Member } from "./types";

type Summary = ReturnType<typeof repaymentSummary>;
const amounts = [
  ["paidPrincipal", "اصل پرداخت‌شده"],
  ["paidInterest", "سود پرداخت‌شده"],
  ["paidBase", "جمع اصل و سود پرداخت‌شده"],
  ["paidPenalty", "جریمه پرداخت‌شده"],
  ["totalPaid", "کل وجه پرداخت‌شده"],
  ["remainingBase", "مانده اصل و سود"],
  ["penalty", "جریمه باقی‌مانده"],
  ["remaining", "مانده کل وام با جریمه"],
  ["interestRebate", "تخفیف سود"],
  ["waivedPenalty", "جریمه بخشوده‌شده"],
] as const;

function SummaryValues({ summary }: { summary: Summary }) {
  return (
    <>
      <dl className="repayment-values">
        {amounts.map(([key, label]) => (
          <div
            key={key}
            className={
              key === "remaining" || key === "totalPaid"
                ? "report-highlight"
                : ""
            }
          >
            <dt>{label}</dt>
            <dd>
              {money(summary[key])} <small>ریال</small>
            </dd>
          </div>
        ))}
      </dl>
      <p className="report-counts">
        <span>
          کل اقساط: <b>{fa(summary.count)}</b>
        </span>
        <span>
          اقساط پرداخت‌شده: <b>{fa(summary.paidCount)}</b>
        </span>
        <span>
          اقساط باقی‌مانده: <b>{fa(summary.remainingCount)}</b>
        </span>
      </p>
    </>
  );
}

export function MemberReportContent({
  member,
  loans,
  organization,
  asOf,
  printing = false,
}: {
  member: Member;
  loans: Loan[];
  organization: string;
  asOf: string;
  printing?: boolean;
}) {
  const summary = repaymentSummary(loans.flatMap((loan) => loan.installments));
  const settled = loans.filter((loan) => loan.remaining === "0").length;
  return (
    <article
      className="print-document member-report"
      aria-label="گزارش پرونده مشتری"
    >
      <div className="document-heading">
        <div>
          <p>{organization}</p>
          <h1>گزارش پرونده مشتری</h1>
        </div>
        <b>تا تاریخ {fa(toJalali(asOf))}</b>
      </div>
      <div className="document-meta">
        <span>
          نام مشتری: <b>{member.fullName}</b>
        </span>
        <span>شماره همراه: {fa(member.phone)}</span>
        <span>کد ملی: {member.nationalId ? fa(member.nationalId) : "—"}</span>
        <span>
          تعداد وام‌ها: {fa(loans.length)} · فعال: {fa(loans.length - settled)}{" "}
          · تسویه‌شده: {fa(settled)}
        </span>
      </div>
      <h3>خلاصه وضعیت مشتری</h3>
      <SummaryValues summary={summary} />
      <p className="help-text report-explanation">
        پرداخت ناقص تا تسویه کامل، جزو اقساط باقی‌مانده است. تخفیف سود و بخشودگی
        جریمه، وجه پرداختی محسوب نمی‌شوند. سهم اصل و سود هر پرداخت به نسبت اصل و
        سود قسط پس از تخفیف محاسبه و به ریال گرد می‌شود.
      </p>
      {loans.length ? (
        loans.map((loan) => (
          <section className="report-loan record-space" key={loan.id}>
            <div className="section-heading">
              <h3>وام شماره {fa(loan.externalId ?? loan.number)}</h3>
              <Badge tone={loan.remaining === "0" ? "success" : "warning"}>
                {loan.remaining === "0" ? "تسویه‌شده" : "در حال بازپرداخت"}
              </Badge>
            </div>
            <p className="help-text">
              اصل وام: {money(loan.principal)} ریال · جمع اقساط:{" "}
              {money(loan.total)} ریال
            </p>
            <SummaryValues summary={repaymentSummary(loan.installments)} />
            <details open={printing || undefined}>
              <summary>
                ریز وضعیت اقساط وام {fa(loan.externalId ?? loan.number)}
              </summary>
              <Table
                headers={[
                  "قسط",
                  "سررسید",
                  "مبلغ قسط",
                  "اصل و سود پرداختی",
                  "جریمه پرداختی",
                  "مانده با جریمه",
                  "وضعیت",
                ]}
              >
                {loan.installments.map((row) => (
                  <tr key={row.id}>
                    <td>{fa(row.index)}</td>
                    <td>{fa(toJalali(row.dueDate))}</td>
                    <td>{money(row.amount)}</td>
                    <td>{money(row.paidBase)}</td>
                    <td>{money(row.paidPenalty)}</td>
                    <td>{money(row.remaining)}</td>
                    <td>
                      {row.remaining === "0"
                        ? "پرداخت کامل"
                        : row.paidBase !== "0" || row.paidPenalty !== "0"
                          ? "پرداخت ناقص"
                          : row.dueDate < asOf
                            ? "سررسید گذشته"
                            : "پرداخت‌نشده"}
                    </td>
                  </tr>
                ))}
              </Table>
            </details>
          </section>
        ))
      ) : (
        <Empty>برای این مشتری وامی ثبت نشده است.</Empty>
      )}
      <p className="receipt-note">
        تمام مبالغ به ریال و بر اساس وضعیت فعلی وام‌های بایگانی‌نشده مشتری است.
      </p>
    </article>
  );
}

export function MemberReport({ member }: { member: Member }) {
  const { data, print } = useApp();
  const loans = data.loans.filter((loan) => loan.memberId === member.id);
  const asOf = today();
  const props = {
    member,
    loans,
    asOf,
    organization: data.settings.organization,
  };
  return (
    <div className="record-space">
      <div className="row-actions report-actions">
        <Button
          onClick={() => print(<MemberReportContent {...props} printing />)}
        >
          <Printer size={16} />
          چاپ گزارش / ذخیره PDF
        </Button>
        <Button
          onClick={() => {
            const values = (summary: Summary) => [
              ...amounts.map(([key]) => summary[key]),
              summary.count,
              summary.paidCount,
              summary.remainingCount,
            ];
            csv(
              `member-${member.id}-report.csv`,
              [
                "مشتری",
                "شماره همراه",
                "کد ملی",
                "تاریخ گزارش",
                "وام",
                "وضعیت",
                ...amounts.map(([, label]) => `${label} (ریال)`),
                "کل اقساط",
                "اقساط پرداخت‌شده",
                "اقساط باقی‌مانده",
              ],
              [
                ...loans.map((loan) => [
                  member.fullName,
                  member.phone,
                  member.nationalId,
                  toJalali(asOf),
                  loan.externalId ?? loan.number,
                  loan.remaining === "0" ? "تسویه‌شده" : "در حال بازپرداخت",
                  ...values(repaymentSummary(loan.installments)),
                ]),
                [
                  member.fullName,
                  member.phone,
                  member.nationalId,
                  toJalali(asOf),
                  "جمع کل",
                  "",
                  ...values(
                    repaymentSummary(
                      loans.flatMap((loan) => loan.installments),
                    ),
                  ),
                ],
              ],
            );
          }}
        >
          <Download size={16} />
          خروجی گزارش CSV
        </Button>
      </div>
      <MemberReportContent {...props} />
    </div>
  );
}

export function MemberReportModal({ member }: { member: Member }) {
  const { close } = useApp();
  return (
    <Modal title="گزارش پرونده مشتری" wide onClose={close}>
      <MemberReport member={member} />
    </Modal>
  );
}

export function MemberReportButton({ member }: { member: Member }) {
  const { modal } = useApp();
  return (
    <Button onClick={() => modal(<MemberReportModal member={member} />)}>
      <FileText size={16} />
      گزارش پرونده مشتری
    </Button>
  );
}
