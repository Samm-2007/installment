import { dayDiff, money, today, toJalali, withSmsOptOut, smsSendingWindow } from "@mehran/domain";
import type { Prisma, User } from "./generated/prisma/client";
import { db } from "./db";
import {
  admin,
  audit,
  fail,
  getLoan,
  loanInclude,
  lock,
  text,
  viewLoan,
  type LoadedLoan,
} from "./service";
import { deliveryState, kavenegarStatuses } from "./sms-delivery";
import { scheduleClock, scheduleKind } from "./sms-schedule";
export function smsStatus() {
  const provider = process.env.SMS_PROVIDER ?? "disabled";
  return {
    provider,
    configured:
      provider === "log" ||
      (provider === "kavenegar" && !!process.env.SMS_API_KEY?.trim()) ||
      (provider === "http" && !!process.env.SMS_HTTP_URL),
    simulation: provider === "log",
  };
}
const render = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all);
async function enqueue(
  tx: Prisma.TransactionClient,
  data: {
    memberId: string;
    loanId: string;
    installmentId?: string;
    phone: string;
    kind: string;
    text: string;
    idempotencyKey: string;
    actorId: string;
  },
) {
  const existing = await tx.smsMessage.findUnique({
    where: { idempotencyKey: data.idempotencyKey },
  });
  if (existing) return existing;
  const message = await tx.smsMessage.create({
    data: { ...data, text: withSmsOptOut(data.text), provider: smsStatus().provider,
      availableAt: smsStatus().simulation ? new Date() : smsSendingWindow().nextAllowedAt },
  });
  await audit(
    tx,
    data.actorId,
    "SMS_QUEUED",
    message.id,
    { loanId: data.loanId, kind: data.kind, phone: data.phone },
    {
      entityType: "SMS",
      loanId: data.loanId,
      after: {
        text: message.text,
        phone: message.phone,
        status: message.status,
      },
    },
  );
  return message;
}
export async function enqueuePaymentSms(
  tx: Prisma.TransactionClient,
  u: User,
  l: LoadedLoan,
  p: any,
  s: any,
) {
  if (!smsStatus().configured) return;
  const body = render(s.smsPaymentTemplate, {
    name: l.member.fullName,
    loan: String(l.externalId ?? l.number),
    amount: money(p.amount),
    receipt: String(p.receipt),
    organization: s.organization,
  });
  return enqueue(tx, {
    memberId: l.memberId,
    loanId: l.id,
    phone: l.member.phone,
    kind: "PAYMENT",
    text: body,
    idempotencyKey: "payment:" + p.id,
    actorId: u.id,
  });
}
export async function queueDirectSms(u: User, loanId: string, b: any) {
  return db.$transaction(async (tx) => {
    await lock(tx, loanId);
    const loan = await getLoan(loanId, tx);
    const settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
    if (!settings.smsEnabled || !smsStatus().configured)
      fail("ابتدا پیامک را در تنظیمات و env فعال کنید");
    const body = withSmsOptOut(text(b.text, 1000, true));
    const key = `direct:${loanId}:${text(b.idempotencyKey, 100, true)}`;
    const reason = text(b.reason, 1000, true);
    const existing = await tx.smsMessage.findUnique({ where: { idempotencyKey: key } });
    if (existing) {
      if (existing.text !== body || existing.actorId !== u.id)
        fail("شناسه ارسال قبلاً برای پیام دیگری استفاده شده است");
      return existing;
    }
    const message = await enqueue(tx, {
      memberId: loan.memberId, loanId, phone: loan.member.phone,
      kind: "DIRECT", text: body, idempotencyKey: key, actorId: u.id,
    });
    await audit(tx, u.id, "SMS_DIRECT_REQUESTED", message.id, { loanId },
      { entityType: "SMS", loanId, reason });
    return message;
  });
}

export async function syncSmsDelivery(readStatuses = kavenegarStatuses) {
  if (smsStatus().provider !== "kavenegar" || !smsStatus().configured)
    return { checked: 0, changed: 0 };
  const messages = await db.smsMessage.findMany({
    where: { provider: "kavenegar", status: "SENT", providerId: { not: null },
      AND: [
        { OR: [
          { deliveryStatus: { in: ["UNCONFIRMED", "PENDING"] } },
          { deliveryStatus: "INVALID", providerStatus: 100, deliveries: { some: {
            status: "SENT", createdAt: { gt: new Date(Date.now() - 48 * 60 * 60 * 1000) },
          } } },
        ] },
        { OR: [{ deliveryCheckedAt: null }, { deliveryCheckedAt: { lt: new Date(Date.now() - 60000) } }] },
      ],
    },
    orderBy: { deliveryCheckedAt: { sort: "asc", nulls: "first" } }, take: 100,
    include: { deliveries: { where: { status: "SENT" }, orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!messages.length) return { checked: 0, changed: 0 };
  const entries = await readStatuses(messages.map((m) => m.providerId!));
  let checked = 0, changed = 0;
  for (const message of messages) {
    const entry = entries.find((e) => String(e.messageid) === message.providerId);
    if (!entry) continue;
    const state = deliveryState(entry.status, message.deliveries[0]?.createdAt ?? message.createdAt);
    await db.$transaction(async (tx) => {
      await lock(tx, "sms:" + message.id);
      const current = await tx.smsMessage.findUniqueOrThrow({ where: { id: message.id } });
      if (current.status !== "SENT" || !["UNCONFIRMED", "PENDING", "INVALID"].includes(current.deliveryStatus)) return;
      await tx.smsMessage.update({ where: { id: message.id }, data: {
        deliveryStatus: state, providerStatus: entry.status, deliveryCheckedAt: new Date(),
      } });
      checked++;
      if (current.providerStatus === entry.status && current.deliveryStatus === state) return;
      changed++;
      await tx.smsAttempt.create({ data: { messageId: message.id,
        status: "DELIVERY_" + state, providerId: message.providerId,
        detail: `${entry.status} — ${entry.statustext}`,
      } });
      await audit(tx, "SYSTEM", "SMS_DELIVERY_UPDATED", message.id, {}, {
        entityType: "SMS", loanId: message.loanId ?? undefined,
        before: { deliveryStatus: current.deliveryStatus, providerStatus: current.providerStatus },
        after: { deliveryStatus: state, providerStatus: entry.status },
      });
    });
  }
  return { checked, changed };
}

export async function queueManualReminder(u: User, loanId: string, b: any) {
  return db.$transaction(async (tx) => {
    await lock(tx, loanId);
    const l = await getLoan(loanId, tx),
      s = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
    if (!s.smsEnabled || !smsStatus().configured)
      fail("ابتدا پیامک را در تنظیمات و env فعال کنید");
    const v = viewLoan(l),
      row = v.installments.find((i) => i.id === b.installmentId);
    if (!row || row.remaining === "0") fail("قسط باز را انتخاب کنید");
    const body = render(
      row.lateDays > 0 ? s.smsOverdueTemplate : s.smsReminderTemplate,
      {
        name: l.member.fullName,
        loan: String(l.externalId ?? l.number),
        installment: String(row.index),
        amount: money(row.remaining),
        dueDate: toJalali(row.dueDate),
        lateDays: String(Math.max(0, dayDiff(today(), row.dueDate))),
        dueStatus: dayDiff(row.dueDate, today()) > 0 ? "سررسید می‌شود" : "سررسید شده است",
        organization: s.organization,
      },
    );
    const reason = text(b.reason, 1000, true);
    const m = await enqueue(tx, {
      memberId: l.memberId,
      loanId,
      installmentId: row.id,
      phone: l.member.phone,
      kind: "MANUAL",
      text: body,
      idempotencyKey: text(b.idempotencyKey, 150, true),
      actorId: u.id,
    });
    await audit(
      tx,
      u.id,
      "SMS_MANUAL_REQUESTED",
      m.id,
      { loanId },
      { entityType: "SMS", loanId, reason },
    );
    return m;
  });
}
export async function planReminders(now = new Date()) {
  const s = await db.settings.findUniqueOrThrow({ where: { id: 1 } }),
    config = smsStatus();
  if (!s.smsEnabled || !s.smsAutomaticReminders || !config.configured) return { queued: 0, disabled: true };
  if (!config.simulation && !smsSendingWindow(now).allowed) return { queued: 0, deferred: true };
  const { date, ready } = scheduleClock(now, s);
  if (!ready) return { queued: 0 };
  const loans = await db.loan.findMany({
    where: { deletedAt: null },
    include: loanInclude,
  });
  let queued = 0;
  for (const l of loans)
    for (const row of viewLoan(l, date).installments) {
      if (row.remaining === "0") continue;
      const kind = scheduleKind(s, row, date);
      if (!kind) continue;
      const key = `scheduled:${date}:${kind}:${row.id}`;
      await db.$transaction(async (tx) => {
        await lock(tx, l.id);
        if (await tx.smsMessage.findFirst({ where: {
          installmentId: row.id,
          idempotencyKey: { startsWith: `scheduled:${date}:` },
        } })) return;
        const settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
        const current = viewLoan(await getLoan(l.id, tx), date).installments.find((i) => i.id === row.id);
        if (!settings.smsEnabled || !settings.smsAutomaticReminders || !scheduleClock(now, settings).ready ||
          !current || scheduleKind(settings, current, date) !== kind) return;
        if (settings.smsMaxReminders > 0) {
          const count = await tx.smsMessage.count({ where: {
            installmentId: row.id, kind: { in: ["REMINDER", "OVERDUE"] },
            status: { notIn: ["CANCELLED", "SKIPPED"] },
          } });
          if (count >= settings.smsMaxReminders) return;
        }
        const body = render(
          kind === "REMINDER" ? settings.smsReminderTemplate : settings.smsOverdueTemplate,
          {
            name: l.member.fullName,
            loan: String(l.externalId ?? l.number),
            installment: String(row.index),
            amount: money(current.remaining),
            dueDate: toJalali(row.dueDate),
            lateDays: String(Math.max(0, dayDiff(date, current.dueDate))),
            dueStatus: dayDiff(current.dueDate, date) > 0 ? "سررسید می‌شود" : "سررسید شده است",
            organization: settings.organization,
          },
        );
        await enqueue(tx, {
          memberId: l.memberId,
          loanId: l.id,
          installmentId: row.id,
          phone: l.member.phone,
          kind,
          text: body,
          idempotencyKey: key,
          actorId: "SYSTEM",
        });
        queued++;
      });
    }
  return { queued };
}
type Delivery = {
  status: "SENT" | "SIMULATED";
  providerId?: string;
  detail: string;
};
class DeliveryError extends Error {
  constructor(
    message: string,
    public uncertain = false,
    public retryable = false,
    public availableAt?: Date,
  ) {
    super(message);
  }
}
export async function sendSms(m: {
  phone: string;
  text: string;
  id: string;
}, now = new Date()): Promise<Delivery> {
  const config = smsStatus();
  if (!config.configured)
    throw new DeliveryError("سرویس پیامک پیکربندی نشده است");
  if (config.simulation)
    return {
      status: "SIMULATED",
      detail: "حالت آزمایشی؛ هیچ پیامکی ارسال نشده است",
    };
  const window = smsSendingWindow(now);
  if (!window.allowed)
    throw new DeliveryError("ارسال پیامک فقط بین ۰۷:۰۰ تا ۲۱:۵۹ تهران مجاز است؛ زمان مجاز بعدی ساعت ۰۷:۰۰ تهران است", false, false, window.nextAllowedAt);
  const finalText = withSmsOptOut(m.text);
  try {
    if (config.provider === "kavenegar") {
      const r = await fetch(
        `https://api.kavenegar.com/v1/${encodeURIComponent(process.env.SMS_API_KEY!.trim())}/sms/send.json`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            receptor: m.phone,
            ...(process.env.SMS_SENDER?.trim()
              ? { sender: process.env.SMS_SENDER.trim() }
              : {}),
            message: finalText,
          }),
          signal: AbortSignal.timeout(15000),
        },
      );
      const data = (await r.json()) as any;
      if (r.ok && data.return?.status === 200 && data.entries?.[0]?.messageid)
        return {
          status: "SENT",
          providerId: String(data.entries[0].messageid),
          detail:
            "درخواست توسط سرویس پذیرفته شد؛ این وضعیت تأیید تحویل به گوشی نیست",
        };
      throw new DeliveryError(
        `پاسخ سرویس: ${data.return?.status ?? r.status} — ${String(data.return?.message ?? "ارسال ناموفق").slice(0, 250)}`,
        false,
        r.status === 429 || r.status >= 500,
      );
    }
    const r = await fetch(process.env.SMS_HTTP_URL!, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.SMS_HTTP_TOKEN
          ? { Authorization: `Bearer ${process.env.SMS_HTTP_TOKEN}` }
          : {}),
      },
      body: JSON.stringify({
        to: m.phone,
        text: finalText,
        idempotencyKey: m.id,
        sender: process.env.SMS_SENDER,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = (await r.json()) as any;
    if (r.ok && data.id)
      return {
        status: "SENT",
        providerId: String(data.id),
        detail: "پذیرفته‌شده توسط درگاه پیامک",
      };
    throw new DeliveryError(
      "پاسخ ناموفق درگاه پیامک: " + r.status,
      !data?.error,
      r.status === 429,
    );
  } catch (e) {
    if (e instanceof DeliveryError) throw e;
    throw new DeliveryError(
      "نتیجه ارسال مشخص نیست؛ پیش از ارسال مجدد، وضعیت سرویس را بررسی کنید",
      true,
      false,
    );
  }
}
export async function dispatchSms(deliver: typeof sendSms = sendSms, now = new Date()) {
  // Unknown delivery is deliberately not retried automatically.
  const stale = await db.smsMessage.findMany({
    where: {
      status: "SENDING",
      updatedAt: { lt: new Date(Date.now() - 300000) },
    },
  });
  for (const m of stale)
    await db.$transaction(async (tx) => {
      await lock(tx, "sms:" + m.id);
      const current = await tx.smsMessage.findUniqueOrThrow({
        where: { id: m.id },
      });
      if (current.status !== "SENDING") return;
      await tx.smsMessage.update({
        where: { id: m.id },
        data: {
          status: "UNKNOWN",
          lastError: "پردازش ارسال متوقف شد؛ نیازمند بررسی نتیجه سرویس",
        },
      });
      await tx.smsAttempt.create({
        data: {
          messageId: m.id,
          status: "UNKNOWN",
          detail: "بازیابی پس از توقف پردازش",
        },
      });
      await audit(
        tx,
        current.actorId,
        "SMS_UNKNOWN",
        current.id,
        { status: "UNKNOWN", detail: "بازیابی پس از توقف پردازش" },
        {
          entityType: "SMS",
          loanId: current.loanId ?? undefined,
          memberId: current.memberId,
          before: { status: current.status },
          after: { status: "UNKNOWN" },
        },
      );
    });
  if (!smsStatus().simulation && !smsSendingWindow(now).allowed)
    return { processed: 0, deferred: true };
  const settings = await db.settings.findUniqueOrThrow({ where: { id: 1 } });
  const pending = await db.smsMessage.findMany({
    where: {
      ...(!settings.smsAutomaticReminders ? { kind: { notIn: ["REMINDER", "OVERDUE"] } } : {}),
      status: { in: ["QUEUED", "RETRY"] },
      availableAt: { lte: new Date() },
    },
    orderBy: { createdAt: "asc" },
    take: 20,
  });
  let processed = 0;
  for (const m of pending) {
    const claimed = await db.$transaction(async (tx) => {
      await lock(tx, "sms:" + m.id);
      const cur = await tx.smsMessage.findUniqueOrThrow({
        where: { id: m.id },
      });
      if (!["QUEUED", "RETRY"].includes(cur.status)) return false;
      const s = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
      if (!s.smsEnabled || !smsStatus().configured) return false;
      if (!s.smsAutomaticReminders && ["REMINDER", "OVERDUE"].includes(cur.kind)) return false;
      if (cur.provider !== smsStatus().provider) {
        await tx.smsMessage.update({
          where: { id: m.id },
          data: {
            status: "HELD",
            lastError: "سرویس ارسال تغییر کرده است؛ پیش از ارسال بررسی کنید",
          },
        });
        await audit(
          tx,
          "SYSTEM",
          "SMS_HELD",
          m.id,
          { loanId: m.loanId },
          { entityType: "SMS", loanId: m.loanId ?? undefined },
        );
        return false;
      }
      if (cur.kind === "DIRECT" && cur.loanId && !(await tx.loan.findFirst({
        where: { id: cur.loanId, deletedAt: null }, select: { id: true },
      }))) {
        await tx.smsMessage.update({ where: { id: cur.id }, data: {
          status: "SKIPPED", lastError: "پرونده وام بایگانی شده است",
        } });
        await audit(tx, "SYSTEM", "SMS_SKIPPED", cur.id, {}, {
          entityType: "SMS", loanId: cur.loanId,
        });
        return false;
      }
      if (m.installmentId && m.loanId) {
        const loan = await tx.loan.findUnique({
          where: { id: m.loanId },
          include: loanInclude,
        });
        const row =
          loan && !loan.deletedAt
            ? viewLoan(loan).installments.find((i) => i.id === m.installmentId)
            : null;
        const scheduled = cur.kind === "REMINDER" || cur.kind === "OVERDUE";
        const clock = scheduleClock(now, s);
        if (scheduled && !clock.ready) return false;
        const expired = scheduled && (cur.idempotencyKey.split(":")[1] !== clock.date ||
          !row || scheduleKind(s, row, clock.date) !== cur.kind);
        if (!row || row.remaining === "0" || expired) {
          await tx.smsMessage.update({
            where: { id: m.id },
            data: {
              status: "SKIPPED",
              lastError: expired ? "زمان‌بندی پیام تغییر کرده یا روز ارسال گذشته است" : "قسط تسویه یا پرونده بایگانی شده است",
            },
          });
          await audit(
            tx,
            "SYSTEM",
            "SMS_SKIPPED",
            m.id,
            { loanId: m.loanId },
            { entityType: "SMS", loanId: m.loanId },
          );
          return false;
        }
      }
      await tx.smsMessage.update({
        where: { id: m.id },
        data: { status: "SENDING", text: withSmsOptOut(cur.text), attempts: { increment: 1 } },
      });
      return true;
    });
    if (!claimed) continue;
    try {
      const result = await deliver({ ...m, text: withSmsOptOut(m.text) });
      await db.$transaction(async (tx) => {
        await tx.smsMessage.update({
          where: { id: m.id },
          data: {
            status: result.status,
            providerId: result.providerId,
            lastError: "",
          },
        });
        await tx.smsAttempt.create({ data: { messageId: m.id, ...result } });
        await audit(
          tx,
          "SYSTEM",
          "SMS_" + result.status,
          m.id,
          { loanId: m.loanId, providerId: result.providerId },
          { entityType: "SMS", loanId: m.loanId ?? undefined },
        );
      });
    } catch (e) {
      const error = e as DeliveryError,
        status = error.availableAt ? "RETRY" : error.uncertain
          ? "UNKNOWN"
          : error.retryable && m.attempts < 2
            ? "RETRY"
            : "FAILED";
      await db.$transaction(async (tx) => {
        await tx.smsMessage.update({
          where: { id: m.id },
          data: {
            status,
            lastError: error.message,
            availableAt: error.availableAt ?? new Date(Date.now() + 60000 * 2 ** m.attempts),
            ...(error.availableAt ? { attempts: { decrement: 1 } } : {}),
          },
        });
        await tx.smsAttempt.create({
          data: { messageId: m.id, status, detail: error.message },
        });
        await audit(
          tx,
          "SYSTEM",
          "SMS_" + status,
          m.id,
          { loanId: m.loanId, error: error.message },
          { entityType: "SMS", loanId: m.loanId ?? undefined },
        );
      });
    }
    processed++;
  }
  return { processed };
}
export async function changeSms(u: User, id: string, b: any) {
  admin(u);
  return db.$transaction(async (tx) => {
    await lock(tx, "sms:" + id);
    const m = await tx.smsMessage.findUniqueOrThrow({ where: { id } }),
      reason = text(b.reason, 1000, true);
    if (b.action === "cancel") {
      if (!["QUEUED", "RETRY"].includes(m.status))
        fail("فقط پیام در صف قابل لغو است");
      await tx.smsMessage.update({
        where: { id },
        data: { status: "CANCELLED", lastError: reason },
      });
      await audit(
        tx,
        u.id,
        "SMS_CANCELLED",
        id,
        {},
        {
          entityType: "SMS",
          loanId: m.loanId ?? undefined,
          reason,
          before: m,
          after: { status: "CANCELLED" },
        },
      );
      return { ok: true };
    }
    if (
      b.action !== "resend" ||
      !["FAILED", "UNKNOWN", "HELD", "CANCELLED"].includes(m.status)
    )
      fail("پیام قابل ارسال مجدد نیست");
    if (m.status === "UNKNOWN" && b.confirmUnknown !== true)
      fail("نتیجه ارسال قبلی نامشخص است؛ احتمال ارسال تکراری را تأیید کنید");
    if (!smsStatus().configured) fail("سرویس پیامک پیکربندی نشده است");
    const next = await enqueue(tx, {
      memberId: m.memberId,
      loanId: m.loanId!,
      installmentId: m.installmentId ?? undefined,
      phone: m.phone,
      kind: "RESEND",
      text: m.text,
      idempotencyKey: `resend:${id}:${text(b.idempotencyKey, 100, true)}`,
      actorId: u.id,
    });
    await audit(
      tx,
      u.id,
      "SMS_RESEND_REQUESTED",
      next.id,
      { originalId: id },
      { entityType: "SMS", loanId: m.loanId ?? undefined, reason },
    );
    return next;
  });
}
