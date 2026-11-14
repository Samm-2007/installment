import { createHash } from "node:crypto";
import { Decimal, iso, today, schedule } from "@mehran/domain";
import type { Prisma, User } from "./generated/prisma/client";
import { db } from "./db";
import {
  admin,
  asDate,
  audit,
  createPaymentTx,
  date,
  fail,
  getLoan,
  lock,
  num,
  parseTerms,
  paymentMetadata,
  text,
  viewLoan,
  type LoadedLoan,
} from "./service";
const json = (v: any) => JSON.parse(JSON.stringify(v));
const digest = (v: any) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
export function assertEventDate(l: LoadedLoan, effectiveOn: string) {
  if (
    effectiveOn > today() ||
    effectiveOn < (l.issuedOn ? iso(l.issuedOn) : iso(l.createdAt))
  )
    fail("تاریخ سند خارج از بازه وام است");
  if (
    l.payments.some((p) => !p.voidedAt && iso(p.paidOn) > effectiveOn) ||
    l.adjustments.some(
      (a) => !a.voidedAt && iso(a.effectiveOn) > effectiveOn,
    ) ||
    l.dueChanges.some((c) => iso(c.effectiveOn) > effectiveOn)
  )
    fail("تاریخ سند نمی‌تواند قبل از آخرین دریافت یا سند مالی باشد");
}
export function waiverQuote(l: LoadedLoan, b: any, s: any) {
  if (!s.waiverEnabled) fail("بخشودگی در تنظیمات غیرفعال است");
  const effectiveOn = date(b.effectiveOn);
  assertEventDate(l, effectiveOn);
  const ids = b.installmentIds;
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length)
    fail("اقساط بخشودگی را انتخاب کنید");
  const selected = viewLoan(l, effectiveOn).installments.filter((i) =>
    ids.includes(i.id),
  );
  if (selected.length !== ids.length) fail("قسط معتبر نیست");
  const max = selected
    .reduce((a, i) => a.plus(i.penalty), new Decimal(0))
    .mul(String(s.waiverMaxPercent))
    .div(100)
    .floor();
  const amount = new Decimal(String(num(b.amount, 1, 900000000000000, true)));
  if (amount.gt(max)) fail("مبلغ بخشودگی از سقف مجاز بیشتر است");
  let rest = amount;
  const rows = selected
    .map((i) => {
      const amount = Decimal.min(rest, i.penalty);
      rest = rest.minus(amount);
      return {
        installmentId: i.id,
        index: i.index,
        penalty: i.penalty,
        amount: amount.toFixed(0),
      };
    })
    .filter((i) => i.amount !== "0");
  return {
    effectiveOn,
    amount: amount.toFixed(0),
    maximum: max.toFixed(0),
    rows,
  };
}
export function settlementQuote(l: LoadedLoan, b: any, s: any) {
  if (!s.settlementEnabled) fail("تسویه زودهنگام در تنظیمات غیرفعال است");
  const effectiveOn = date(b.effectiveOn);
  assertEventDate(l, effectiveOn);
  const v = viewLoan(l, effectiveOn);
  if (v.remaining === "0") fail("این وام تسویه شده است");
  const policy = {
    rebatePercent: String(s.settlementRebatePercent),
    penaltyWaiverPercent: String(s.settlementPenaltyWaiverPercent),
  };
  const rows = v.installments
    .filter((i) => i.remaining !== "0")
    .map((i) => {
      const futureInterest =
        i.dueDate > effectiveOn
          ? Decimal.max(
              0,
              new Decimal(i.interest.toString())
                .minus(i.paidBase)
                .minus(i.creditedBase),
            )
          : new Decimal(0);
      const interestRebate = Decimal.min(
        i.base,
        futureInterest.mul(policy.rebatePercent).div(100).floor(),
      );
      const penaltyWaiver = new Decimal(i.penalty)
        .mul(policy.penaltyWaiverPercent)
        .div(100)
        .floor();
      return {
        installmentId: i.id,
        index: i.index,
        base: i.base,
        penalty: i.penalty,
        futureInterest: futureInterest.toFixed(0),
        interestRebate: interestRebate.toFixed(0),
        penaltyWaiver: penaltyWaiver.toFixed(0),
      };
    });
  const sum = (key: string) =>
    rows.reduce((a, i) => a.plus((i as any)[key]), new Decimal(0)).toFixed(0);
  const interestRebate = sum("interestRebate"),
    penaltyWaiver = sum("penaltyWaiver"),
    amount = new Decimal(v.remaining)
      .minus(interestRebate)
      .minus(penaltyWaiver)
      .toFixed(0);
  const quote = {
    effectiveOn,
    gross: v.remaining,
    interestRebate,
    penaltyWaiver,
    amount,
    policy,
    rows,
  };
  return {
    ...quote,
    token: digest({
      quote,
      revision: l.revision,
      payments: l.payments.filter((p) => !p.voidedAt).map((p) => p.id),
      adjustments: l.adjustments.filter((a) => !a.voidedAt).map((a) => a.id),
      dueChanges: l.dueChanges.map((c) => c.id),
    }),
  };
}
export async function applyWaiver(
  tx: Prisma.TransactionClient,
  u: User,
  l: LoadedLoan,
  b: any,
  s: any,
) {
  const q = waiverQuote(l, b, s),
    reason = text(b.reason, 1000, true),
    key = text(b.idempotencyKey, 150, true);
  if (
    await tx.financialAdjustment.findFirst({
      where: { idempotencyKey: { startsWith: key + ":" } },
    })
  )
    fail("این بخشودگی قبلاً ثبت شده است", 409);
  const created = [];
  for (const row of q.rows)
    created.push(
      await tx.financialAdjustment.create({
        data: {
          loanId: l.id,
          installmentId: row.installmentId,
          kind: "PENALTY_WAIVER",
          amount: row.amount,
          effectiveOn: asDate(q.effectiveOn),
          reason,
          actorId: u.id,
          idempotencyKey: key + ":" + row.installmentId,
        },
      }),
    );
  const after = viewLoan(await getLoan(l.id, tx), q.effectiveOn);
  await audit(
    tx,
    u.id,
    "PENALTY_WAIVED",
    l.id,
    { quote: q, adjustmentIds: created.map((a) => a.id) },
    {
      entityType: "LOAN",
      loanId: l.id,
      reason,
      before: viewLoan(l, q.effectiveOn),
      after,
    },
  );
  return { applied: true, quote: q, adjustments: created };
}
export async function applySettlement(
  tx: Prisma.TransactionClient,
  u: User,
  l: LoadedLoan,
  b: any,
  s: any,
) {
  const q = settlementQuote(l, b, s);
  if (q.token !== b.token)
    fail(
      "مانده یا تنظیمات از زمان پیش‌نمایش تغییر کرده است؛ دوباره محاسبه کنید",
      409,
    );
  const reason = text(b.reason, 1000, true),
    key = text(b.idempotencyKey, 150, true),
    meta = paymentMetadata(b);
  const record = await tx.settlement.create({
    data: {
      loanId: l.id,
      effectiveOn: asDate(q.effectiveOn),
      gross: q.gross,
      interestRebate: q.interestRebate,
      penaltyWaiver: q.penaltyWaiver,
      amount: q.amount,
      policy: q.policy,
      actorId: u.id,
      reason,
    },
  });
  for (const row of q.rows)
    for (const [kind, amount] of [
      ["INTEREST_REBATE", row.interestRebate],
      ["PENALTY_WAIVER", row.penaltyWaiver],
    ])
      if (amount !== "0")
        await tx.financialAdjustment.create({
          data: {
            loanId: l.id,
            installmentId: row.installmentId,
            kind,
            amount,
            effectiveOn: asDate(q.effectiveOn),
            reason,
            actorId: u.id,
            settlementId: record.id,
            idempotencyKey: key + ":" + row.installmentId + ":" + kind,
          },
        });
  let paymentId: string | null = null;
  if (new Decimal(q.amount).gt(0)) {
    const payment = await createPaymentTx(tx, u, {
      loanId: l.id,
      installmentIds: q.rows
        .filter((i) =>
          new Decimal(i.base)
            .plus(i.penalty)
            .minus(i.interestRebate)
            .minus(i.penaltyWaiver)
            .gt(0),
        )
        .map((i) => i.installmentId),
      paidOn: q.effectiveOn,
      amount: q.amount,
      ...meta,
      note: reason + (meta.note ? " — " + meta.note : ""),
      idempotencyKey: key,
    });
    paymentId = payment.id;
  }
  await tx.settlement.update({ where: { id: record.id }, data: { paymentId } });
  await audit(
    tx,
    u.id,
    "LOAN_SETTLED_EARLY",
    l.id,
    { quote: q, settlementId: record.id, paymentId },
    {
      entityType: "LOAN",
      loanId: l.id,
      reason,
      before: viewLoan(l, q.effectiveOn),
      after: viewLoan(await getLoan(l.id, tx), q.effectiveOn),
    },
  );
  return { applied: true, settlementId: record.id, paymentId, quote: q };
}
export async function requestFinancial(
  u: User,
  loanId: string,
  b: any,
  kind: "WAIVE_PENALTY" | "SETTLE_LOAN",
) {
  return db.$transaction(
    async (tx) => {
      await lock(tx, loanId);
      const l = await getLoan(loanId, tx),
        s = await tx.settings.findUniqueOrThrow({ where: { id: 1 } }),
        reason = text(b.reason, 1000, true);
      const q =
        kind === "WAIVE_PENALTY"
          ? waiverQuote(l, b, s)
          : settlementQuote(l, b, s);
      if (kind === "SETTLE_LOAN" && (q as any).token !== b.token)
        fail("پیش‌نمایش تسویه معتبر نیست؛ دوباره محاسبه کنید", 409);
      const required =
        kind === "WAIVE_PENALTY"
          ? s.waiverApprovalRequired
          : s.settlementApprovalRequired;
      if (!required) {
        admin(u);
        return kind === "WAIVE_PENALTY"
          ? applyWaiver(tx, u, l, b, s)
          : applySettlement(tx, u, l, b, s);
      }
      if (
        await tx.approval.findFirst({
          where: { kind, targetId: loanId, status: "PENDING" },
        })
      )
        fail("درخواست مشابه در انتظار تأیید است", 409);
      const r = await tx.approval.create({
        data: {
          kind,
          targetId: loanId,
          targetLabel: `وام ${l.externalId ?? l.number} — ${l.member.fullName}`,
          reason,
          requesterId: u.id,
          payload: json({ ...b, quote: q }),
        },
      });
      await audit(
        tx,
        u.id,
        "REQUEST_CREATED",
        loanId,
        { kind, requestId: r.id, payload: r.payload },
        { entityType: "LOAN", loanId, reason },
      );
      return { applied: false, request: r, quote: q };
    },
    { timeout: 20000 },
  );
}
export async function reverseAdjustment(u: User, id: string, b: any) {
  admin(u);
  return db.$transaction(async (tx) => {
    const original = await tx.financialAdjustment.findUniqueOrThrow({
      where: { id },
    });
    await lock(tx, original.loanId);
    const a = await tx.financialAdjustment.findUniqueOrThrow({ where: { id } });
    if (a.voidedAt || a.settlementId)
      fail(
        "این سند قابل برگشت مستقل نیست؛ تسویه را از طریق لغو رسید برگردانید",
      );
    const l = await getLoan(a.loanId, tx);
    if (
      l.payments.some((p) => !p.voidedAt && p.createdAt > a.createdAt) ||
      l.adjustments.some((x) => !x.voidedAt && x.createdAt > a.createdAt)
    )
      fail("ابتدا اسناد مالی بعدی را برگشت دهید");
    const reason = text(b.reason, 1000, true);
    await tx.financialAdjustment.update({
      where: { id },
      data: { voidedAt: new Date() },
    });
    await audit(
      tx,
      u.id,
      "ADJUSTMENT_REVERSED",
      id,
      { original: a },
      {
        entityType: "ADJUSTMENT",
        loanId: a.loanId,
        reason,
        before: a,
        after: { voided: true },
      },
    );
    return { ok: true };
  });
}
export async function reverseZeroSettlement(u: User, id: string, b: any) {
  admin(u);
  return db.$transaction(async (tx) => {
    const original = await tx.settlement.findUniqueOrThrow({ where: { id } });
    await lock(tx, original.loanId);
    const record = await tx.settlement.findUniqueOrThrow({ where: { id } });
    if (record.voidedAt) fail("تسویه قبلاً برگشت خورده است");
    if (record.paymentId || !new Decimal(record.amount.toString()).isZero())
      fail("تسویه دارای دریافت را از طریق درخواست لغو رسید برگردانید");
    const l = await getLoan(record.loanId, tx);
    if (
      l.payments.some((p) => !p.voidedAt && p.createdAt > record.createdAt) ||
      l.adjustments.some(
        (a) =>
          !a.voidedAt &&
          a.settlementId !== id &&
          a.createdAt > record.createdAt,
      )
    )
      fail("ابتدا اسناد مالی بعدی را برگشت دهید");
    const reason = text(b.reason, 1000, true),
      voidedAt = new Date();
    await tx.financialAdjustment.updateMany({
      where: { settlementId: id, voidedAt: null },
      data: { voidedAt },
    });
    await tx.settlement.update({ where: { id }, data: { voidedAt } });
    await audit(
      tx,
      u.id,
      "SETTLEMENT_REVERSED",
      l.id,
      { settlementId: id, original: record },
      {
        entityType: "LOAN",
        loanId: l.id,
        reason,
        before: viewLoan(l),
        after: viewLoan(await getLoan(l.id, tx)),
      },
    );
    return { ok: true };
  });
}
export function amendmentPreview(l: LoadedLoan, b: any, s: any) {
  if (
    l.payments.some((p) => !p.voidedAt) ||
    l.adjustments.some((a) => !a.voidedAt)
  )
    fail(
      "شرایط مالی وام دارای دریافت یا بخشودگی بازنویسی نمی‌شود؛ ابتدا اسناد مربوط را برگشت دهید. جابه‌جایی سررسید همچنان ممکن است",
    );
  const terms = parseTerms(b, s);
  const rows = b.customRows ?? schedule(terms);
  if (
    !Array.isArray(rows) ||
    rows.length !== terms.count ||
    rows.some(
      (r: any, n: number) =>
        r.index !== n + 1 ||
        !r.dueDate ||
        new Decimal(String(r.amount)).lte(0) ||
        new Decimal(String(r.principal)).lt(0) ||
        new Decimal(String(r.interest)).lt(0) ||
        !new Decimal(String(r.amount)).eq(
          new Decimal(String(r.principal)).plus(String(r.interest)),
        ),
    ) ||
    !rows
      .reduce(
        (sum: Decimal, r: any) => sum.plus(String(r.principal)),
        new Decimal(0),
      )
      .eq(terms.principal)
  )
    fail("جدول اصلاحی با اصل وام و تعداد اقساط سازگار نیست");
  rows.forEach((r: any, n: number) => {
    date(r.dueDate);
    if (n > 0 && r.dueDate < rows[n - 1].dueDate)
      fail("سررسیدهای جدول باید به ترتیب باشند");
  });
  return { terms, rows, before: viewLoan(l), revision: l.revision + 1 };
}
export async function amendLoanTx(
  tx: Prisma.TransactionClient,
  u: User,
  l: LoadedLoan,
  b: any,
  s: any,
) {
  admin(u);
  const p = amendmentPreview(l, b, s),
    reason = text(b.reason, 1000, true),
    revision = l.revision + 1,
    issuedOn = b.issuedOn
      ? date(b.issuedOn)
      : l.issuedOn
        ? iso(l.issuedOn)
        : iso(l.createdAt);
  if (issuedOn > p.terms.firstDue || issuedOn > today())
    fail("تاریخ صدور معتبر نیست");
  const before = json(l),
    after = json({
      ...p.terms,
      issuedOn,
      notes: text(b.notes, 1000),
      rows: p.rows,
    });
  await tx.loanRevision.create({
    data: { loanId: l.id, revision, actorId: u.id, reason, before, after },
  });
  await tx.loan.update({
    where: { id: l.id },
    data: {
      ...p.terms,
      interestMethod: b.customRows ? "CUSTOM" : p.terms.interestMethod,
      issuedOn: asDate(issuedOn),
      firstDue: asDate(p.terms.firstDue),
      notes: text(b.notes, 1000),
      revision,
      installments: {
        create: p.rows.map((i: any) => ({
          ...i,
          revision,
          dueDate: asDate(i.dueDate),
        })),
      },
    },
  });
  await audit(
    tx,
    u.id,
    "LOAN_AMENDED",
    l.id,
    { revision },
    { entityType: "LOAN", loanId: l.id, reason, before, after },
  );
  return { revision };
}
export async function amendLoan(u: User, id: string, b: any) {
  return db.$transaction(
    async (tx) => {
      await lock(tx, id);
      return amendLoanTx(
        tx,
        u,
        await getLoan(id, tx),
        b,
        await tx.settings.findUniqueOrThrow({ where: { id: 1 } }),
      );
    },
    { timeout: 20000 },
  );
}
export async function rescheduleLoan(u: User, id: string, b: any) {
  admin(u);
  return db.$transaction(async (tx) => {
    await lock(tx, id);
    const l = await getLoan(id, tx),
      reason = text(b.reason, 1000, true),
      effectiveOn = today(),
      v = viewLoan(l),
      changes = b.changes;
    if (
      !Array.isArray(changes) ||
      !changes.length ||
      new Set(changes.map((c) => c.id)).size !== changes.length
    )
      fail("اقساط و سررسیدهای جدید را مشخص کنید");
    const before = v.installments.map((i) => ({
      id: i.id,
      dueDate: i.dueDate,
      penalty: i.penalty,
    }));
    for (const c of changes) {
      const row = v.installments.find((i) => i.id === c.id);
      if (!row || row.remaining === "0")
        fail("سررسید قسط تسویه‌شده تغییر نمی‌کند");
      const newDue = date(c.dueDate);
      if (newDue < effectiveOn) fail("سررسید جدید نمی‌تواند در گذشته باشد");
      if (newDue === row.dueDate) continue;
      await tx.dueDateChange.create({
        data: {
          loanId: id,
          installmentId: row.id,
          fromDate: asDate(row.dueDate),
          toDate: asDate(newDue),
          effectiveOn: asDate(effectiveOn),
          actorId: u.id,
          reason,
        },
      });
    }
    const after = viewLoan(await getLoan(id, tx));
    if (
      after.installments.some(
        (i, n, a) => n > 0 && i.dueDate < a[n - 1].dueDate,
      )
    )
      fail("ترتیب سررسید اقساط باید حفظ شود؛ اقساط بعدی را نیز جابه‌جا کنید");
    await audit(
      tx,
      u.id,
      "DUE_DATES_CHANGED",
      id,
      { effectiveOn, changes },
      {
        entityType: "LOAN",
        loanId: id,
        reason,
        before,
        after: after.installments.map((i) => ({
          id: i.id,
          dueDate: i.dueDate,
          penalty: i.penalty,
        })),
      },
    );
    return after;
  });
}
export async function recordFollowUp(u: User, loanId: string, b: any) {
  return db.$transaction(async (tx) => {
    await lock(tx, loanId);
    await getLoan(loanId, tx);
    let previous = null;
    if (b.replacesId) {
      previous = await tx.followUp.findUniqueOrThrow({
        where: { id: b.replacesId },
      });
      if (previous.loanId !== loanId) fail("پیگیری متعلق به این وام نیست");
      if (previous.actorId !== u.id && u.role !== "ADMIN")
        fail("ویرایش پیگیری دیگران فقط برای مدیر مجاز است", 403);
      if (await tx.followUp.findFirst({ where: { replacesId: previous.id } }))
        fail("این پیگیری نسخه جدیدتری دارد", 409);
      text(b.changeReason, 1000, true);
    }
    if (
      !["CALL", "SMS", "IN_PERSON", "OTHER"].includes(b.contactType) ||
      !["CONTACTED", "NO_ANSWER", "PROMISE", "REFUSED", "OTHER"].includes(
        b.outcome,
      ) ||
      !["OPEN", "DONE"].includes(b.status ?? "OPEN")
    )
      fail("نوع یا نتیجه پیگیری معتبر نیست");
    const data = {
      loanId,
      actorId: u.id,
      actorName: u.name,
      contactType: b.contactType,
      outcome: b.outcome,
      note: text(b.note, 2000, true),
      promisedOn: b.promisedOn ? asDate(date(b.promisedOn)) : null,
      promisedAmount: b.promisedAmount
        ? String(num(b.promisedAmount, 1, 900000000000000, true))
        : null,
      nextOn: b.nextOn ? asDate(date(b.nextOn)) : null,
      status: b.status ?? "OPEN",
      replacesId: previous?.id ?? null,
      changeReason: text(b.changeReason, 1000),
    };
    if (
      data.outcome === "PROMISE" &&
      (!data.promisedOn || !data.promisedAmount)
    )
      fail("تاریخ و مبلغ وعده پرداخت را وارد کنید");
    const f = await tx.followUp.create({ data });
    await audit(
      tx,
      u.id,
      previous ? "FOLLOWUP_CORRECTED" : "FOLLOWUP_CREATED",
      f.id,
      { loanId },
      {
        entityType: "FOLLOWUP",
        loanId,
        reason: data.changeReason || data.note,
        before: previous,
        after: f,
      },
    );
    return f;
  });
}
