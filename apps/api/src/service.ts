import { Prisma, type User } from "./generated/prisma/client";
import {
  Decimal,
  daysPastDue,
  installmentCategory,
  assess,
  iso,
  localDate,
  today,
  schedule,
  penaltyFor,
  type LoanTerms,
} from "@mehran/domain";
import { db } from "./db";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function fail(message: string, status = 400): never {
  throw new HttpError(status, message);
}
export function text(v: unknown, max = 500, required = false) {
  if (typeof v !== "string")
    return required ? fail("اطلاعات ضروری را وارد کنید") : "";
  const s = v.trim();
  if (s.length > max || (required && !s))
    fail("طول یا مقدار اطلاعات واردشده معتبر نیست");
  return s;
}
export function num(v: unknown, min: number, max: number, integer = false) {
  const n = Number(v);
  if (
    !["string", "number"].includes(typeof v) ||
    v === "" ||
    v == null ||
    !Number.isFinite(n) ||
    n < min ||
    n > max ||
    (integer && !Number.isInteger(n))
  )
    fail("مقدار عددی خارج از محدوده مجاز است");
  return n;
}
export function date(v: unknown) {
  const s = text(v, 10, true);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    !Number.isFinite(Date.parse(s)) ||
    new Date(s).toISOString().slice(0, 10) !== s
  )
    fail("تاریخ معتبر نیست");
  return s;
}
export const asDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
export function obj(v: unknown): Record<string, any> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    fail("اطلاعات درخواست معتبر نیست");
  return v as Record<string, any>;
}
export const publicUser = (u: User) => ({
  id: u.id,
  name: u.name,
  username: u.username,
  role: u.role,
  active: u.active,
});
export const admin = (u: User) => {
  if (u.role !== "ADMIN") fail("این عملیات فقط برای مدیر مجاز است", 403);
};
export const loanInclude = {
  member: true,
  installments: {
    orderBy: [{ revision: "desc" as const }, { index: "asc" as const }],
    include: { allocations: { include: { payment: true } } },
  },
  adjustments: { orderBy: { createdAt: "asc" as const } },
  dueChanges: { orderBy: { createdAt: "asc" as const } },
  revisions: { orderBy: { revision: "desc" as const } },
  settlements: true,
  followUps: { orderBy: { createdAt: "desc" as const } },
  payments: {
    include: { user: { select: { name: true } }, allocations: true },
    orderBy: { createdAt: "desc" as const },
  },
} satisfies Prisma.LoanInclude;
export type LoadedLoan = Prisma.LoanGetPayload<{ include: typeof loanInclude }>;
export async function getLoan(
  id: string,
  client: Prisma.TransactionClient | typeof db = db,
) {
  const loan = await client.loan.findUnique({
    where: { id },
    include: loanInclude,
  });
  if (!loan || loan.deletedAt) fail("وام پیدا نشد", 404);
  return loan!;
}
export function viewLoan(l: LoadedLoan, asOf = today()) {
  const rows = l.installments
    .filter((i) => i.revision === l.revision)
    .map((i) => {
      const events: import("@mehran/domain").LedgerEvent[] = i.allocations
        .filter((a) => !a.payment.voidedAt)
        .map((a) => ({
          paidOn: iso(a.payment.paidOn),
          base: String(a.base),
          penalty: String(a.penalty),
          adjustment: String(a.adjustment),
          createdAt: a.payment.createdAt.toISOString(),
        }));
      for (const a of l.adjustments.filter(
        (a) => a.installmentId === i.id && !a.voidedAt,
      ))
        events.push({
          paidOn: iso(a.effectiveOn),
          base: "0",
          penalty: "0",
          adjustment:
            a.kind === "PENALTY_WAIVER"
              ? new Decimal(a.amount.toString()).negated().toFixed(0)
              : "0",
          credit: a.kind === "INTEREST_REBATE" ? String(a.amount) : "0",
          createdAt: a.createdAt.toISOString(),
        });
      for (const c of l.dueChanges.filter((c) => c.installmentId === i.id))
        events.push({
          paidOn: iso(c.effectiveOn),
          base: "0",
          penalty: "0",
          newDueDate: iso(c.toDate),
          createdAt: c.createdAt.toISOString(),
        });
      const balance = assess(
        String(i.amount),
        iso(i.dueDate),
        {
          penaltyRate: String(l.penaltyRate),
          penaltyMode: l.penaltyMode,
          graceDays: l.graceDays,
        },
        events,
        asOf,
      );
      return {
        ...i,
        allocations: undefined,
        ...balance,
        daysPastDue: daysPastDue(balance.effectiveDueDate, asOf),
        arrearsCategory: installmentCategory({ dueDate: balance.effectiveDueDate, remaining: balance.remaining }, asOf),
        originalDueDate: iso(i.dueDate),
        dueDate: balance.effectiveDueDate,
        waivedPenalty: l.adjustments
          .filter(
            (a) =>
              a.installmentId === i.id &&
              !a.voidedAt &&
              a.kind === "PENALTY_WAIVER" &&
              iso(a.effectiveOn) <= asOf,
          )
          .reduce((s, a) => s.plus(String(a.amount)), new Decimal(0))
          .toFixed(0),
        status:
          balance.remaining === "0"
            ? "PAID"
            : balance.paidBase !== "0" || balance.paidPenalty !== "0"
              ? "PARTIAL"
              : balance.lateDays > 0
                ? "LATE"
                : "PENDING",
      };
    });
  const total = (key: string, arr: any[] = rows) =>
    arr.reduce((a, i) => a.plus(i[key]), new Decimal(0)).toFixed(0);
  const remaining = total("remaining");
  const gross = total("amount");
  const paid = total("paidBase");
  const penalty = total("penalty");
  const paidPenalty = total("paidPenalty");
  return {
    ...l,
    firstDue: iso(l.firstDue),
    installments: rows,
    payments: l.payments.map((p) => ({ ...p, paidOn: iso(p.paidOn) })),
    total: gross,
    paid,
    paidPenalty,
    penalty,
    remaining,
    remainingBase: total("base"),
    interestRebate: total("creditedBase"),
    waivedPenalty: total("waivedPenalty"),
    historicalInstallments: l.installments
      .filter((i) => i.revision !== l.revision)
      .map((i) => ({ ...i, allocations: undefined, dueDate: iso(i.dueDate) })),
    status: remaining === "0" ? "SETTLED" : "ACTIVE",
  };
}
export function parseTerms(b: Record<string, any>, settings: any): LoanTerms {
  const interestMethod = b.interestMethod ?? settings.interestMethod,
    penaltyMode = b.penaltyMode ?? settings.penaltyMode;
  if (
    !["ANNUITY", "FLAT", "ZERO"].includes(interestMethod) ||
    !["SIMPLE", "COMPOUND"].includes(penaltyMode)
  )
    fail("روش محاسبه معتبر نیست");
  return {
    principal: String(num(b.principal, 1, 900000000000000, true)),
    annualRate:
      interestMethod === "ZERO"
        ? "0"
        : String(num(b.annualRate ?? String(settings.annualRate), 0, 100)),
    interestMethod,
    count: num(b.count, 1, 360, true),
    firstDue: date(b.firstDue),
    penaltyRate: String(
      num(b.penaltyRate ?? String(settings.penaltyRate), 0, 100),
    ),
    penaltyMode,
    graceDays: num(b.graceDays ?? settings.graceDays, 0, 365, true),
  };
}
export async function audit(
  tx: Prisma.TransactionClient,
  userId: string,
  action: string,
  targetId: string,
  details: any,
  context: {
    entityType?: string;
    loanId?: string;
    memberId?: string;
    reason?: string;
    before?: any;
    after?: any;
  } = {},
) {
  const safe = JSON.parse(JSON.stringify(details));
  await tx.audit.create({
    data: {
      userId,
      action,
      targetId,
      details: safe,
    },
  });
  const actor = await tx.user.findUnique({
    where: { id: userId },
    select: { name: true },
  });
  const entityType =
    context.entityType ??
    (action.startsWith("MEMBER")
      ? "MEMBER"
      : action.startsWith("LOAN")
        ? "LOAN"
        : action.startsWith("PAYMENT")
          ? "PAYMENT"
          : action.startsWith("SETTINGS")
            ? "SETTINGS"
            : action.startsWith("IMPORT")
              ? "IMPORT"
              : "SYSTEM");
  let loanId =
    context.loanId ??
    safe.loanId ??
    (entityType === "LOAN" ? targetId : undefined);
  const memberId =
    context.memberId ??
    (entityType === "MEMBER"
      ? targetId
      : loanId
        ? (
            await tx.loan.findUnique({
              where: { id: loanId },
              select: { memberId: true },
            })
          )?.memberId
        : undefined);
  return tx.document.create({
    data: {
      kind: action,
      entityType,
      entityId: targetId,
      loanId,
      memberId,
      actorId: userId,
      actorName: actor?.name ?? "سیستم",
      reason: context.reason ?? safe.reason ?? "",
      before:
        (context.before ?? safe.previous) != null
          ? JSON.parse(JSON.stringify(context.before ?? safe.previous))
          : Prisma.DbNull,
      after:
        (context.after ?? safe.data) != null
          ? JSON.parse(JSON.stringify(context.after ?? safe.data))
          : Prisma.DbNull,
      details: safe,
    },
  });
}
export async function lock(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))::text`;
}
export function paymentQuote(
  loan: LoadedLoan,
  b: Record<string, any>,
  settings: any,
) {
  const paidOn = date(b.paidOn);
  if (paidOn > today()) fail("تاریخ پرداخت نمی‌تواند در آینده باشد");
  if (paidOn < (loan.issuedOn ? iso(loan.issuedOn) : localDate(loan.createdAt)))
    fail("تاریخ پرداخت پیش از تاریخ صدور وام است");
  if (loan.payments.some((p) => !p.voidedAt && iso(p.paidOn) > paidOn))
    fail("تاریخ دریافت باید برابر یا پس از آخرین دریافت این وام باشد");
  if (
    loan.adjustments.some((a) => !a.voidedAt && iso(a.effectiveOn) > paidOn) ||
    loan.dueChanges.some((c) => iso(c.effectiveOn) > paidOn)
  )
    fail("تاریخ دریافت باید پس از آخرین سند مالی یا تغییر سررسید باشد");
  const ids = b.installmentIds;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 360 ||
    new Set(ids).size !== ids.length
  )
    fail("حداقل یک قسط انتخاب کنید");
  const selected = viewLoan(loan, paidOn).installments.filter((i) =>
    ids.includes(i.id),
  );
  if (selected.length !== ids.length)
    fail("اقساط انتخاب‌شده متعلق به این وام نیست");
  if (
    b.overrideDays != null &&
    (!settings.allowPenaltyOverride || ids.length !== 1)
  )
    fail("تغییر روز تأخیر مجاز نیست؛ فقط یک قسط انتخاب کنید");
  const rows = selected.map((i) => {
    if (i.remaining === "0") fail("قسط انتخاب‌شده قبلاً تسویه شده است");
    let adjustment = new Decimal(0),
      penalty = new Decimal(i.penalty);
    if (b.overrideDays != null) {
      const days = num(b.overrideDays, 0, 36500, true);
      const target = penaltyFor(
        i.base,
        0,
        days,
        String(loan.penaltyRate),
        loan.penaltyMode,
      ).round();
      adjustment = target.minus(penalty);
      penalty = target;
    }
    return {
      id: i.id,
      index: i.index,
      base: i.base,
      penalty: penalty.toFixed(0),
      adjustment: adjustment.toFixed(0),
      lateDays: b.overrideDays ?? i.lateDays,
      remaining: new Decimal(i.base).plus(penalty).toFixed(0),
    };
  });
  return {
    paidOn,
    rows,
    total: rows
      .reduce((a, i) => a.plus(i.remaining), new Decimal(0))
      .toFixed(0),
  };
}
export const paymentMethods = [
  "CASH",
  "CARD_TRANSFER",
  "BANK_TRANSFER",
  "POS",
  "OTHER",
];
export function paymentMetadata(b: Record<string, any>) {
  const method = b.method ?? "BANK_TRANSFER";
  if (!paymentMethods.includes(method)) fail("نوع دریافت معتبر نیست");
  return {
    method,
    reference: text(b.reference, 100),
    note: text(b.note, 1000),
  };
}
export async function createPaymentTx(
  tx: Prisma.TransactionClient,
  user: User,
  b: Record<string, any>,
) {
  const loanId = text(b.loanId, 100, true),
    key = text(b.idempotencyKey, 100, true),
    meta = paymentMetadata(b);
  await lock(tx, loanId);
  const existing = await tx.payment.findUnique({
    where: { idempotencyKey: key },
  });
  if (existing) {
    if (
      existing.loanId !== loanId ||
      existing.userId !== user.id ||
      String(existing.amount) !== String(b.amount) ||
      iso(existing.paidOn) !== b.paidOn ||
      existing.reference !== meta.reference ||
      existing.method !== meta.method
    )
      fail("شناسه دریافت با اطلاعات متفاوت استفاده شده است", 409);
    return existing;
  }
  const loan = await getLoan(loanId, tx),
    settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } }),
    q = paymentQuote(loan, b, settings),
    amount = new Decimal(String(num(b.amount, 1, 900000000000000, true)));
  if (amount.gt(q.total))
    fail("مبلغ دریافت از مانده اقساط انتخاب‌شده بیشتر است");
  if (b.overrideDays != null && !meta.note)
    fail("علت تغییر روز تأخیر را بنویسید");
  let rest = amount;
  const allocations = [];
  for (const row of q.rows) {
    if (rest.eq(0)) break;
    let base = new Decimal(0),
      penalty = new Decimal(0);
    if (settings.penaltyFirst) {
      penalty = Decimal.min(rest, row.penalty);
      rest = rest.minus(penalty);
      base = Decimal.min(rest, row.base);
      rest = rest.minus(base);
    } else {
      base = Decimal.min(rest, row.base);
      rest = rest.minus(base);
      penalty = Decimal.min(rest, row.penalty);
      rest = rest.minus(penalty);
    }
    allocations.push({
      installmentId: row.id,
      base: base.toFixed(0),
      penalty: penalty.toFixed(0),
      adjustment: row.adjustment,
      overrideDays: b.overrideDays ?? null,
    });
  }
  const payment = await tx.payment.create({
    data: {
      loanId,
      userId: user.id,
      paidOn: asDate(q.paidOn),
      amount: amount.toFixed(0),
      ...meta,
      externalId: b.externalId ? text(b.externalId, 100, true) : null,
      idempotencyKey: key,
      allocations: { create: allocations },
    },
    include: { allocations: true },
  });
  await audit(
    tx,
    user.id,
    "PAYMENT_CREATED",
    payment.id,
    { loanId, after: payment },
    { loanId, after: payment, reason: meta.note },
  );
  if (
    !b.suppressSms &&
    settings.smsEnabled &&
    settings.smsPaymentConfirmation
  ) {
    const { enqueuePaymentSms } = await import("./sms");
    await enqueuePaymentSms(tx, user, loan, payment, settings);
  }
  return payment;
}
export async function createPayment(user: User, b: Record<string, any>) {
  return db.$transaction((tx) => createPaymentTx(tx, user, b), {
    timeout: 15000,
  });
}
export async function reviewRequest(
  user: User,
  id: string,
  b: Record<string, any>,
) {
  admin(user);
  if (!["APPROVED", "REJECTED"].includes(b.status))
    fail("نتیجه بررسی معتبر نیست");
  return db.$transaction(
    async (tx) => {
      const request = await tx.approval.findUnique({ where: { id } });
      if (!request) fail("درخواست پیدا نشد", 404);
      await lock(tx, request!.kind + request!.targetId);
      const current = await tx.approval.findUniqueOrThrow({ where: { id } });
      if (current.status !== "PENDING")
        fail("این درخواست قبلاً بررسی شده است", 409);
      if (b.status === "APPROVED") {
        if (current.kind === "VOID_PAYMENT") {
          const payment = await tx.payment.findUniqueOrThrow({
            where: { id: current.targetId },
          });
          await lock(tx, payment.loanId);
          if (payment.voidedAt) fail("دریافت قبلاً لغو شده است");
          if (
            await tx.payment.count({
              where: {
                loanId: payment.loanId,
                voidedAt: null,
                createdAt: { gt: payment.createdAt },
              },
            })
          )
            fail("برای حفظ محاسبات، ابتدا دریافت‌های بعدی این وام را لغو کنید");
          const beforeLoan = await getLoan(payment.loanId, tx);
          if (
            beforeLoan.adjustments.some(
              (a) => !a.voidedAt && a.createdAt > payment.createdAt,
            )
          )
            fail("ابتدا بخشودگی یا اسناد مالی بعد از این دریافت را برگشت دهید");
          const settlement = await tx.settlement.findFirst({
            where: { paymentId: payment.id, voidedAt: null },
          });
          if (settlement) {
            await tx.financialAdjustment.updateMany({
              where: { settlementId: settlement.id, voidedAt: null },
              data: { voidedAt: new Date() },
            });
            await tx.settlement.update({
              where: { id: settlement.id },
              data: { voidedAt: new Date() },
            });
            await audit(
              tx,
              user.id,
              "SETTLEMENT_REVERSED",
              settlement.loanId,
              { settlementId: settlement.id },
              {
                entityType: "LOAN",
                loanId: settlement.loanId,
                reason: current.reason,
                before: settlement,
                after: { voided: true },
              },
            );
          }
          await tx.payment.update({
            where: { id: payment.id },
            data: { voidedAt: new Date() },
          });
          const queuedConfirmations = await tx.smsMessage.findMany({
            where: {
              idempotencyKey: "payment:" + payment.id,
              status: { in: ["QUEUED", "RETRY"] },
            },
          });
          for (const message of queuedConfirmations) {
            await lock(tx, "sms:" + message.id);
            const cancelled = await tx.smsMessage.updateMany({
              where: { id: message.id, status: { in: ["QUEUED", "RETRY"] } },
              data: {
                status: "CANCELLED",
                lastError: "رسید دریافت برگشت خورده است",
              },
            });
            if (cancelled.count)
              await audit(
                tx,
                user.id,
                "SMS_CANCELLED",
                message.id,
                { paymentId: payment.id },
                {
                  entityType: "SMS",
                  loanId: payment.loanId,
                  reason: "رسید دریافت برگشت خورده است",
                  before: { status: message.status },
                  after: { status: "CANCELLED" },
                },
              );
          }
          await audit(
            tx,
            user.id,
            "PAYMENT_VOIDED",
            payment.id,
            { loanId: payment.loanId, receipt: payment.receipt },
            {
              entityType: "PAYMENT",
              loanId: payment.loanId,
              reason: current.reason,
              before: viewLoan(beforeLoan),
              after: viewLoan(await getLoan(payment.loanId, tx)),
            },
          );
        } else if (current.kind === "DELETE_LOAN") {
          await lock(tx, current.targetId);
          if (
            await tx.payment.count({
              where: { loanId: current.targetId, voidedAt: null },
            })
          )
            fail("وام دارای دریافت فعال است؛ ابتدا دریافت‌ها را لغو کنید");
          const before = await getLoan(current.targetId, tx);
          const archived = await tx.loan.update({
            where: { id: current.targetId },
            data: { deletedAt: new Date() },
          });
          await audit(
            tx,
            user.id,
            "LOAN_ARCHIVED",
            archived.id,
            { requestId: current.id },
            {
              entityType: "LOAN",
              loanId: archived.id,
              reason: current.reason,
              before: viewLoan(before),
              after: archived,
            },
          );
        } else if (current.kind === "DELETE_MEMBER") {
          await lock(tx, current.targetId);
          if (
            await tx.loan.count({
              where: { memberId: current.targetId, deletedAt: null },
            })
          )
            fail(
              "این فرد وام فعال دارد؛ ابتدا درخواست بایگانی وام را بررسی کنید",
            );
          const before = await tx.member.findUniqueOrThrow({
            where: { id: current.targetId },
          });
          const archived = await tx.member.update({
            where: { id: current.targetId },
            data: { deletedAt: new Date() },
          });
          await audit(
            tx,
            user.id,
            "MEMBER_ARCHIVED",
            archived.id,
            { requestId: current.id },
            {
              entityType: "MEMBER",
              memberId: archived.id,
              reason: current.reason,
              before,
              after: archived,
            },
          );
        } else if (
          current.kind === "WAIVE_PENALTY" ||
          current.kind === "SETTLE_LOAN"
        ) {
          await lock(tx, current.targetId);
          const loan = await getLoan(current.targetId, tx),
            settings = await tx.settings.findUniqueOrThrow({
              where: { id: 1 },
            }),
            { applyWaiver, applySettlement } = await import("./operations");
          const payload = {
            ...(current.payload as any),
            reason: current.reason,
          };
          if (current.kind === "WAIVE_PENALTY")
            await applyWaiver(tx, user, loan, payload, settings);
          else await applySettlement(tx, user, loan, payload, settings);
        } else fail("نوع درخواست معتبر نیست");
      }
      const updated = await tx.approval.update({
        where: { id },
        data: {
          status: b.status,
          reviewerId: user.id,
          reviewNote: text(b.note, 1000),
          reviewedAt: new Date(),
        },
      });
      await audit(tx, user.id, "REQUEST_" + b.status, current.targetId, {
        kind: current.kind,
        reason: current.reason,
      });
      return updated;
    },
    { timeout: 30000 },
  );
}
export async function createLoanTx(
  tx: Prisma.TransactionClient,
  user: User,
  b: Record<string, any>,
) {
  const memberId = text(b.memberId, 100, true);
  await lock(tx, memberId);
  const member = await tx.member.findUnique({ where: { id: memberId } });
  if (!member || member.deletedAt) fail("فرد پیدا نشد", 404);
  const settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } }),
    terms = parseTerms(b, settings),
    rows = schedule(terms);
  const issuedOn = b.issuedOn
    ? date(b.issuedOn)
    : terms.firstDue < today()
      ? terms.firstDue
      : today();
  if (issuedOn > today() || issuedOn > terms.firstDue)
    fail("تاریخ صدور وام باید حداکثر امروز و قبل از اولین سررسید باشد");
  const loan = await tx.loan.create({
    data: {
      memberId,
      ...terms,
      issuedOn: asDate(issuedOn),
      externalId: b.externalId ? text(b.externalId, 100, true) : null,
      firstDue: asDate(terms.firstDue),
      notes: text(b.notes, 1000),
      installments: {
        create: rows.map((i) => ({ ...i, dueDate: asDate(i.dueDate) })),
      },
    },
  });
  const snapshot = { ...terms, issuedOn, rows };
  await tx.loanRevision.create({
    data: {
      loanId: loan.id,
      revision: 1,
      actorId: user.id,
      reason: "ثبت اولیه وام",
      before: {},
      after: snapshot,
    },
  });
  await audit(tx, user.id, "LOAN_CREATED", loan.id, snapshot, {
    after: snapshot,
    reason: text(b.notes, 1000),
  });
  return loan;
}
export async function createLoan(user: User, b: Record<string, any>) {
  return db.$transaction((tx) => createLoanTx(tx, user, b), { timeout: 15000 });
}

export function memberData(b: Record<string, any>) {
  const nationalId = text(b.nationalId, 10);
  if (nationalId && !/^\d{10}$/.test(nationalId))
    fail("کد ملی باید ۱۰ رقم باشد");
  const phone = text(b.phone, 20, true);
  if (!/^09\d{9}$/.test(phone))
    fail("شماره همراه باید ۱۱ رقم و با ۰۹ شروع شود");
  return {
    fullName: text(b.fullName, 120, true),
    nationalId: nationalId || null,
    phone,
    address: text(b.address, 500),
    guarantor: text(b.guarantor, 250),
    notes: text(b.notes, 1000),
    ...(b.externalId ? { externalId: text(b.externalId, 100, true) } : {}),
  };
}
