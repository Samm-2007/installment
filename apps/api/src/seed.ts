import { db } from "./db";
import { createLoan, createPayment } from "./service";
import { addDays, addJalaliMonths, today } from "@mehran/domain";

await db.settings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
const password = process.env.ADMIN_PASSWORD;
if (!password || password.length < 10)
  throw new Error("ADMIN_PASSWORD must contain at least 10 characters");
const admin = await db.user.upsert({
  where: { username: "admin" },
  update: {},
  create: {
    username: "admin",
    name: "مدیر سیستم",
    role: "ADMIN",
    passwordHash: await Bun.password.hash(password),
  },
});
if (process.env.SEED_DEMO === "true") {
  const operator = await db.user.upsert({
    where: { username: "operator" },
    update: {},
    create: {
      username: "operator",
      name: "کاربر آزمایشی",
      role: "OPERATOR",
      passwordHash: await Bun.password.hash("Operator@1405"),
    },
  });
  const samples = [
    ["آرمان رضایی", "09120000001", "1111111111", 400000000, 18],
    ["سارا احمدی", "09120000002", "2222222222", 250000000, 12],
    ["مهدی کریمی", "09120000003", "3333333333", 120000000, 6],
    ["نرگس محمدی", "09120000004", "4444444444", 600000000, 24],
    ["رضا موسوی", "09120000005", "5555555555", 180000000, 12],
  ] as const;
  for (const [
    index,
    [name, phone, nationalId, principal, count],
  ] of samples.entries()) {
    const member = await db.member.upsert({
      where: { nationalId },
      update: {},
      create: {
        fullName: name,
        phone,
        nationalId,
        address: "نشانی نمونه — اطلاعات این پرونده آزمایشی است",
        guarantor: "ضامن آزمایشی",
        notes: "داده نمونه برای بررسی دفترچه اقساط",
      },
    });
    let loan = await db.loan.findFirst({ where: { memberId: member.id } });
    if (!loan) {
      loan = await createLoan(admin, {
        memberId: member.id,
        principal,
        count,
        annualRate: index === 2 ? 0 : 18,
        interestMethod: index === 2 ? "ZERO" : "ANNUITY",
        firstDue: addJalaliMonths(today(), index === 4 ? -4 : -2),
        issuedOn: addDays(addJalaliMonths(today(), index === 4 ? -4 : -2), -20),
        notes: "قرارداد نمونه؛ نرخ‌ها صرفاً برای نمایش هستند",
      });
    }
    if (
      index < 3 &&
      !(await db.payment.count({ where: { loanId: loan.id } }))
    ) {
      const row = await db.installment.findFirstOrThrow({
        where: { loanId: loan.id, index: 1 },
      });
      await createPayment(operator, {
        loanId: loan.id,
        installmentIds: [row.id],
        paidOn: row.dueDate.toISOString().slice(0, 10),
        amount: String(
          index === 1 ? Math.floor(Number(row.amount) / 2) : row.amount,
        ),
        reference: `DEMO-${index + 1}`,
        note: "دریافت آزمایشی",
        idempotencyKey: `seed-payment-${loan.id}`,
      });
    }
  }
  const payment = await db.payment.findFirst({
    where: { userId: operator.id },
    include: { loan: { include: { member: true } } },
  });
  if (
    payment &&
    !(await db.approval.count({ where: { targetId: payment.id } }))
  )
    await db.approval.create({
      data: {
        kind: "VOID_PAYMENT",
        targetId: payment.id,
        targetLabel: `رسید ${payment.receipt} — ${payment.loan.member.fullName}`,
        reason: "درخواست نمونه برای نمایش روند تأیید مدیر",
        requesterId: operator.id,
      },
    });
}
console.log(
  "Database initialized. Demo data:",
  process.env.SEED_DEMO === "true",
);
await db.$disconnect();
