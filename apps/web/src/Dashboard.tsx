import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpLeft,
  CalendarClock,
  CheckCheck,
  CircleDollarSign,
  Download,
  Printer,
  UsersRound,
  Wallet,
} from "lucide-react";
import {
  Decimal,
  daysPastDue,
  digits,
  addDays,
  dayDiff,
  today,
  toJalali,
  addJalaliMonths,
} from "@mehran/domain";
import { useApp } from "./state";
import { csv, fa, money } from "./lib";
import { Badge, Button, Empty, SearchBox, Select, Table } from "./ui";
import { category, PaymentForm, ReceiptModal } from "./Loans";
export function Dashboard() {
  const { data, modal, go, print } = useApp();
  const { loans, settings } = data;
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all");
  const now = today(),
    jmonth = toJalali(now).slice(0, 7);
  const rows = loans.flatMap((l) =>
      l.installments.map((i) => ({ loan: l, row: i })),
    ),
    payments = loans
      .flatMap((l) =>
        l.payments
          .filter((p) => !p.voidedAt)
          .map((p) => ({ loan: l, payment: p })),
      )
      .sort(
        (a, b) =>
          b.payment.paidOn.localeCompare(a.payment.paidOn) ||
          b.payment.createdAt.localeCompare(a.payment.createdAt),
      );
  const late = rows.filter(
    ({ row: i }) => daysPastDue(i.dueDate) > 0 && i.remaining !== "0",
  );
  const dueSoon = rows
    .filter(
      ({ row: i }) =>
        i.remaining !== "0" &&
        dayDiff(i.dueDate, now) >= 0 &&
        dayDiff(i.dueDate, now) <= 30,
    )
    .sort((a, b) => a.row.dueDate.localeCompare(b.row.dueDate));
  const sum = (arr: any[], fn: (a: any) => string | number) =>
    arr.reduce((s, a) => s.plus(fn(a)), new Decimal(0)).toFixed(0);
  const received = sum(payments, ({ payment: p }) => p.amount),
    paidPenalty = sum(loans, (l) => l.paidPenalty);
  const pastDue = late.filter(({ row: i }) => category(i) === "سررسید گذشته"),
    currentAfterDue = late.filter(({ row: i }) => category(i) === "پس از سررسید");
  const overdue = late.filter(({ row: i }) => category(i) === "معوق"),
    doubtful = late.filter(({ row: i }) => category(i) === "مشکوک‌الوصول");
  const active = loans.filter((l) => l.status === "ACTIVE");
  const filtered = payments.filter(
    ({ loan: l, payment: p }) =>
      [l.member.fullName, String(l.number), p.reference, String(p.receipt)]
        .join(" ")
        .includes(digits(search)) &&
      (filter === "all" ||
        (filter === "today" && p.paidOn === now) ||
        (filter === "month" && toJalali(p.paidOn).slice(0, 7) === jmonth)),
  );
  const top = [
    {
      label: "دریافتی امروز",
      value: sum(
        payments.filter(({ payment: p }) => p.paidOn === now),
        ({ payment: p }) => p.amount,
      ),
      icon: CircleDollarSign,
      tone: "green",
      action: () => setFilter("today"),
    },
    {
      label: "سررسیدهای ۳۰ روز آینده",
      value: sum(dueSoon, ({ row: i }) => i.remaining),
      icon: CalendarClock,
      tone: "blue",
      action: () =>
        document
          .getElementById("upcoming")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      label: "مانده اقساط پرداخت‌نشده پس از سررسید",
      value: sum(late, ({ row: i }) => i.remaining),
      icon: ArrowUpLeft,
      tone: "amber",
      action: () => go("loans/late"),
    },
    {
      label: "مانده کل با دیرکرد",
      value: sum(loans, (l) => l.remaining),
      icon: Wallet,
      tone: "navy",
      action: () => go("loans"),
    },
  ];
  const details = [
    ["تعداد وام‌ها", fa(loans.length), "فقره"],
    ["اصل وام‌ها", money(sum(loans, (l) => l.principal)), "ریال"],
    ["جمع اقساط با سود", money(sum(loans, (l) => l.total)), "ریال"],
    [
      "دریافتی بابت اقساط",
      money(new Decimal(received).minus(paidPenalty)),
      "ریال",
    ],
    ["دیرکرد دریافت‌شده", money(paidPenalty), "ریال"],
    ["مانده بدون دیرکرد", money(sum(loans, (l) => l.remainingBase)), "ریال"],
    ["دیرکرد باقی‌مانده", money(sum(loans, (l) => l.penalty)), "ریال"],
    [
      "پس از سررسید (۱ تا ۵۹ روز)",
      fa(currentAfterDue.length) +
        " مورد · " +
        money(sum(currentAfterDue, ({ row: i }) => i.remaining)),
      "ریال",
    ],
    [
      "سررسید گذشته (۶۰ تا ۱۷۹ روز)",
      fa(pastDue.length) +
        " مورد · " +
        money(sum(pastDue, ({ row: i }) => i.remaining)),
      "ریال",
    ],
    [
      "اقساط معوق (۱۸۰ تا ۵۳۹ روز)",
      fa(overdue.length) +
        " مورد · " +
        money(sum(overdue, ({ row: i }) => i.remaining)),
      "ریال",
    ],
    [
      "مشکوک‌الوصول (۵۴۰ روز و بیشتر)",
      fa(doubtful.length) +
        " مورد · " +
        money(sum(doubtful, ({ row: i }) => i.remaining)),
      "ریال",
    ],
    [
      "دریافتی ماه جاری",
      money(
        sum(
          payments.filter(({ payment: p }) =>
            toJalali(p.paidOn).startsWith(jmonth),
          ),
          ({ payment: p }) => p.amount,
        ),
      ),
      "ریال",
    ],
    [
      "وام‌های تسویه‌شده",
      fa(loans.length - active.length) + " از " + fa(loans.length),
      "فقره",
    ],
    [
      "افراد دارای بدهی",
      fa(new Set(active.map((l) => l.memberId)).size),
      "نفر",
    ],
  ];
  const months = Array.from({ length: 6 }, (_, i) => {
    const date = addJalaliMonths(now, i - 5),
      key = toJalali(date).slice(0, 7);
    return {
      label: key,
      amount: sum(
        payments.filter(({ payment: p }) => toJalali(p.paidOn).startsWith(key)),
        ({ payment: p }) => p.amount,
      ),
    };
  });
  const max = Math.max(1, ...months.map((m) => Number(m.amount)));
  const exportPayments = () =>
    csv(
      "payments.csv",
      ["رسید", "نام", "وام", "تاریخ", "مبلغ ریال", "پیگیری"],
      filtered.map(({ loan: l, payment: p }) => [
        p.receipt,
        l.member.fullName,
        l.number,
        toJalali(p.paidOn),
        p.amount,
        p.reference,
      ]),
    );
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>داشبورد مدیریتی</h2>
          <p>وضعیت دفترچه‌ها در {fa(toJalali(now))} · همه مبالغ به ریال</p>
        </div>
        <div className="row-actions">
          <Button
            onClick={() =>
              print(
                <div className="print-document">
                  <h1>{settings.organization}</h1>
                  <h2>گزارش وضعیت تا {fa(toJalali(now))}</h2>
                  <Table headers={["شاخص", "مقدار", "واحد"]}>
                    {[
                      ...top.map((t) => [t.label, money(t.value), "ریال"]),
                      ...details,
                    ].map(([a, b, c]) => (
                      <tr key={a}>
                        <td>{a}</td>
                        <td>{b}</td>
                        <td>{c}</td>
                      </tr>
                    ))}
                  </Table>
                </div>,
              )
            }
          >
            <Printer size={17} />
            چاپ داشبورد
          </Button>
          <Button tone="primary" onClick={() => go("loans/new")}>
            <Wallet size={17} />
            ثبت وام
          </Button>
        </div>
      </div>
      <div className="stats-grid">
        {top.map((t) => (
          <button
            className={"stat-card " + t.tone}
            key={t.label}
            onClick={t.action}
          >
            <div>
              <span>{t.label}</span>
              <t.icon size={20} />
            </div>
            <b>
              {money(t.value)} <small>ریال</small>
            </b>
            <span className="stat-caption">
              مشاهده جزئیات <ArrowDownLeft size={14} />
            </span>
          </button>
        ))}
      </div>
      <div className="panel overview">
        <div className="section-heading">
          <h3>خلاصه وضعیت دفترچه‌ها</h3>
          <Badge>{fa(data.members.length)} عضو</Badge>
        </div>
        <div className="detail-stats">
          {details.map(([label, value, unit]) => (
            <div key={label}>
              <span>{label}</span>
              <b>
                {value} <small>{unit}</small>
              </b>
            </div>
          ))}
        </div>
      </div>
      <div className="dashboard-columns">
        <div className="panel" id="upcoming">
          <div className="section-heading">
            <div>
              <h3>
                <CalendarClock size={19} /> اقساط نزدیک به سررسید
              </h3>
              <p>امروز تا {fa(toJalali(addDays(now, 30)))}</p>
            </div>
            <Badge tone="blue">{fa(dueSoon.length)} قسط</Badge>
          </div>
          {dueSoon.length ? (
            <Table
              headers={[
                "مشتری / وام",
                "قسط",
                "سررسید",
                "مانده (ریال)",
                "عملیات",
              ]}
            >
              {dueSoon.slice(0, 8).map(({ loan: l, row: i }) => (
                <tr key={i.id}>
                  <td>
                    <div className="person-cell">
                      <strong>{l.member.fullName}</strong>
                      <small>وام {fa(l.number)}</small>
                    </div>
                  </td>
                  <td>{fa(i.index)}</td>
                  <td className="digits">{fa(toJalali(i.dueDate))}</td>
                  <td className="amount">{money(i.remaining)}</td>
                  <td>
                    <Button
                      tone="primary small-button"
                      onClick={() =>
                        modal(<PaymentForm loan={l} ids={[i.id]} />)
                      }
                    >
                      ثبت پرداخت
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty>تا ۳۰ روز آینده قسط بازی وجود ندارد.</Empty>
          )}
        </div>
        <div className="panel collection-chart">
          <div className="section-heading">
            <div>
              <h3>روند وصول ماهانه</h3>
              <p>دریافت‌های ثبت‌شده و لغونشده</p>
            </div>
          </div>
          <div className="chart-unit">مبلغ دریافتی · ریال</div>
          <div className="bar-chart">
            {months.map((m) => (
              <div key={m.label} className="bar-column">
                <span className="bar-value">
                  {Number(m.amount) ? money(m.amount) : "۰"}
                </span>
                <div className="bar-space">
                  <div
                    className="bar"
                    style={{
                      height:
                        Math.max(
                          Number(m.amount) > 0 ? 3 : 0,
                          (Number(m.amount) / max) * 100,
                        ) + "%",
                    }}
                    title={money(m.amount) + " ریال"}
                  />
                </div>
                <span className="bar-label">{fa(m.label)}</span>
              </div>
            ))}
          </div>
          <small className="chart-caption">
            ماه شمسی · شش ماه منتهی به {fa(jmonth)}
          </small>
        </div>
      </div>
      <div className="panel">
        <div className="section-heading">
          <div>
            <h3>
              <CheckCheck size={20} /> دریافت‌های ثبت‌شده
            </h3>
            <p>سوابق دریافت و چاپ رسید</p>
          </div>
          <Button onClick={exportPayments}>
            <Download size={16} />
            خروجی CSV
          </Button>
        </div>
        <div className="toolbar">
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="جستجوی نام، شماره وام، رسید یا پیگیری"
          />
          <Select
            label="بازه دریافت"
            value={filter}
            onChange={setFilter}
            options={{
              all: "همه دریافت‌ها",
              today: "امروز",
              month: "ماه جاری",
            }}
          />
        </div>
        {filtered.length ? (
          <Table
            headers={[
              "مشتری",
              "وام",
              "رسید",
              "تاریخ پرداخت",
              "مبلغ دریافتی (ریال)",
              "شماره پیگیری",
              "عملیات",
            ]}
          >
            {filtered.map(({ loan: l, payment: p }) => (
              <tr key={p.id}>
                <td>
                  <button
                    className="text-button"
                    onClick={() => go("loans/" + l.id)}
                  >
                    {l.member.fullName}
                  </button>
                </td>
                <td>{fa(l.number)}</td>
                <td>{fa(p.receipt)}</td>
                <td className="digits">{fa(toJalali(p.paidOn))}</td>
                <td className="amount">{money(p.amount)}</td>
                <td>{p.reference ? fa(p.reference) : "—"}</td>
                <td>
                  <Button
                    onClick={() => modal(<ReceiptModal loan={l} payment={p} />)}
                  >
                    <Printer size={15} />
                    چاپ رسید
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>دریافتی مطابق این فیلتر ثبت نشده است.</Empty>
        )}
      </div>
    </>
  );
}
