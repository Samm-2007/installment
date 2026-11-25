import { beforeAll, afterAll, describe, test, expect } from "bun:test";
import ExcelJS from "exceljs";
import { Decimal, addDays, addJalaliMonths, iso, today, withSmsOptOut } from "@mehran/domain";
import { app } from "../src";
import { db } from "../src/db";
import { viewLoan, getLoan } from "../src/service";
import { dispatchSms, planReminders, sendSms, syncSmsDelivery } from "../src/sms";
if (
  new URL(process.env.DATABASE_URL!).searchParams.get("schema") !==
  "integration_test"
)
  throw new Error("Use test:integration");
const prefix = "phase2-" + crypto.randomUUID().slice(0, 8);
let cookie = "",
  opCookie = "",
  memberId = "",
  adminId = "",
  late: any,
  settle: any;
const originalEnv = { ...process.env };
async function req(
  path: string,
  body?: unknown,
  auth = cookie,
  method?: string,
) {
  const form = body instanceof FormData;
  const res = await app.handle(
    new Request("http://localhost/api" + path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: {
        ...(auth ? { cookie: auth } : {}),
        ...(!form && body !== undefined
          ? { "content-type": "application/json" }
          : {}),
      },
      body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const type = res.headers.get("content-type") ?? "";
  return {
    status: res.status,
    data: type.includes("json")
      ? ((await res.json()) as any)
      : await res.arrayBuffer(),
    headers: res.headers,
  };
}
async function loan(overrides: any = {}) {
  const r = await req("/loans", {
    memberId,
    principal: "1200000",
    count: 3,
    annualRate: 12,
    interestMethod: "FLAT",
    penaltyRate: 6,
    penaltyMode: "SIMPLE",
    firstDue: addJalaliMonths(today(), -1),
    issuedOn: addJalaliMonths(today(), -2),
    ...overrides,
  });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  return (await req("/loans/" + r.data.id)).data;
}
async function settings(patch: any) {
  const s = (await req("/bootstrap")).data.settings;
  const r = await req("/settings", { ...s, ...patch }, cookie, "PUT");
  expect(r.status, JSON.stringify(r.data)).toBe(200);
}
async function approve(id: string) {
  const r = await req("/requests/" + id + "/review", { status: "APPROVED" });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  return r;
}
async function csvBatch(
  kind: string,
  content: string,
  name = prefix + "-" + kind + ".csv",
) {
  const f = new FormData();
  f.set("kind", kind);
  f.set("file", new File([content], name, { type: "text/csv" }));
  const r = await req("/imports", f);
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  return r.data;
}
async function preview(batch: any, options: any = {}) {
  const r = await req("/imports/" + batch.id + "/preview", {
    mapping: batch.mapping,
    mode: "SKIP",
    reason: "ورود آزمایشی " + prefix,
    ...options,
  });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  return r.data;
}
beforeAll(async () => {
  await db.settings.upsert({
    where: { id: 1 },
    create: { id: 1 },
    update: {
      waiverEnabled: true,
      waiverMaxPercent: 100,
      waiverApprovalRequired: true,
      settlementEnabled: true,
      settlementRebatePercent: 100,
      settlementPenaltyWaiverPercent: 0,
      settlementApprovalRequired: true,
      smsEnabled: false,
      annualRate: 18,
      penaltyRate: 6,
      penaltyMode: "SIMPLE",
      graceDays: 0,
    },
  });
  const a = await db.user.create({
    data: {
      name: prefix,
      username: prefix,
      passwordHash: await Bun.password.hash("Testing@1405!"),
      role: "ADMIN",
    },
  });
  adminId = a.id;
  const o = await db.user.create({
    data: {
      name: prefix + " op",
      username: prefix + "op",
      passwordHash: await Bun.password.hash("Testing@1405!"),
      role: "OPERATOR",
    },
  });
  cookie = (
    await req(
      "/auth/login",
      { username: a.username, password: "Testing@1405!" },
      "",
    )
  ).headers
    .get("set-cookie")!
    .split(";")[0];
  opCookie = (
    await req(
      "/auth/login",
      { username: o.username, password: "Testing@1405!" },
      "",
    )
  ).headers
    .get("set-cookie")!
    .split(";")[0];
  const m = await req("/members", { fullName: prefix, phone: "09121112222" });
  memberId = m.data.id;
  late = await loan();
  settle = await loan({
    count: 12,
    firstDue: addJalaliMonths(today(), 1),
    principal: "1000000",
  });
});
afterAll(async () => {
  for (const key of [
    "SMS_PROVIDER",
    "SMS_API_KEY",
    "SMS_SENDER",
    "SMS_HTTP_URL",
    "SMS_HTTP_TOKEN",
    "S3_BUCKET",
    "S3_ENDPOINT",
    "S3_REGION",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
    "S3_FORCE_PATH_STYLE",
  ]) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  await db.settings.update({ where: { id: 1 }, data: { smsEnabled: false } });
  await db.$disconnect();
});
describe("documented financial operations", () => {
  test("a member correction requires a reason and preserves before/after", async () => {
    expect(
      (
        await req(
          "/members/" + memberId,
          { fullName: prefix + " changed", phone: "09121112222" },
          cookie,
          "PATCH",
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await req(
          "/members/" + memberId,
          {
            fullName: prefix + " changed",
            phone: "09121112222",
            reason: "اصلاح نام",
          },
          cookie,
          "PATCH",
        )
      ).status,
    ).toBe(200);
    const d = await db.document.findFirstOrThrow({
      where: { entityId: memberId, kind: "MEMBER_UPDATED" },
      orderBy: { number: "desc" },
    });
    expect((d.before as any).fullName).toBe(prefix);
    expect((d.after as any).fullName).toBe(prefix + " changed");
  });
  test("document and audit history reject overwrite/deletion in PostgreSQL", async () => {
    const d = await db.document.findFirstOrThrow({
      where: { actorId: adminId },
    });
    await expect(
      Promise.resolve(
        db.document.update({
          where: { id: d.id },
          data: { reason: "overwrite" },
        }),
      ),
    ).rejects.toThrow();
    await expect(
      Promise.resolve(db.document.delete({ where: { id: d.id } })),
    ).rejects.toThrow();
    const a = await db.audit.findFirstOrThrow({ where: { userId: adminId } });
    await expect(
      Promise.resolve(db.audit.delete({ where: { id: a.id } })),
    ).rejects.toThrow();
  });
  test("independent waiver waits for approval and never counts as cash", async () => {
    const i = late.installments[0],
      before = (await req("/loans/" + late.id)).data;
    expect(Number(i.penalty)).toBeGreaterThan(100);
    const r = await req(
      "/loans/" + late.id + "/waivers",
      {
        effectiveOn: today(),
        installmentIds: [i.id],
        amount: "100",
        reason: "بخشودگی آزمایشی",
        idempotencyKey: prefix + "waive",
      },
      opCookie,
    );
    expect(r.status).toBe(200);
    expect(r.data.applied).toBe(false);
    expect((await req("/loans/" + late.id)).data.penalty).toBe(before.penalty);
    await approve(r.data.request.id);
    const after = (await req("/loans/" + late.id)).data;
    expect(new Decimal(before.penalty).minus(after.penalty).toFixed(0)).toBe(
      "100",
    );
    expect(after.paidPenalty).toBe("0");
    expect(after.waivedPenalty).toBe("100");
    await req("/adjustments/" + after.adjustments[0].id + "/reverse", {
      reason: "برگشت بخشودگی آزمایشی",
    });
    expect((await req("/loans/" + late.id)).data.penalty).toBe(before.penalty);
  });
  test("moving due dates keeps original rows and realized penalties", async () => {
    const before = (await req("/loans/" + late.id)).data,
      newFirst = addJalaliMonths(today(), 1);
    const r = await req("/loans/" + late.id + "/reschedule", {
      reason: "مهلت پرداخت مستند",
      changes: before.installments.map((i: any, n: number) => ({
        id: i.id,
        dueDate: addJalaliMonths(newFirst, n),
      })),
    });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.penalty).toBe(before.penalty);
    expect(r.data.installments[0].lateDays).toBe(0);
    expect(
      iso(
        (
          await db.installment.findUniqueOrThrow({
            where: { id: before.installments[0].id },
          })
        ).dueDate,
      ),
    ).toBe(before.installments[0].dueDate);
    expect(r.data.installments[0].dueDate).toBe(newFirst);
  });
  test("early settlement rebates future interest with an independent receipt; void reverses both", async () => {
    const q = await req("/loans/" + settle.id + "/settlement-quote", {
      effectiveOn: today(),
    });
    expect(q.status).toBe(200);
    expect(q.data.gross).toBe("1120000");
    expect(q.data.interestRebate).toBe("120000");
    expect(q.data.amount).toBe("1000000");
    const r = await req(
      "/loans/" + settle.id + "/settlements",
      {
        effectiveOn: today(),
        reason: "تسویه آزمایشی",
        token: q.data.token,
        method: "CASH",
        idempotencyKey: prefix + "settlement",
      },
      opCookie,
    );
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    await approve(r.data.request.id);
    const v = (await req("/loans/" + settle.id)).data;
    expect(v.remaining).toBe("0");
    expect(v.paid).toBe("1000000");
    expect(v.interestRebate).toBe("120000");
    expect(v.payments[0].method).toBe("CASH");
    const cancel = await req("/requests", {
      kind: "VOID_PAYMENT",
      targetId: v.payments[0].id,
      reason: "برگشت تسویه آزمایشی",
    });
    await approve(cancel.data.id);
    const restored = (await req("/loans/" + settle.id)).data;
    expect(restored.remaining).toBe("1120000");
    expect(restored.interestRebate).toBe("0");
    expect(restored.settlements[0].voidedAt).not.toBeNull();
  });
  test("a settlement with only waived penalty has a documented reversal without a receipt", async () => {
    await settings({
      penaltyFirst: false,
      settlementPenaltyWaiverPercent: 100,
    });
    try {
      const l = await loan({
        count: 1,
        interestMethod: "ZERO",
        principal: "100000",
      });
      const p = await req("/payments", {
        loanId: l.id,
        installmentIds: [l.installments[0].id],
        amount: "100000",
        paidOn: today(),
        idempotencyKey: prefix + "base-only",
      });
      expect(p.status).toBe(200);
      const q = (
        await req("/loans/" + l.id + "/settlement-quote", {
          effectiveOn: today(),
        })
      ).data;
      expect(q.amount).toBe("0");
      const r = await req("/loans/" + l.id + "/settlements", {
        effectiveOn: today(),
        reason: "تسویه بدون وجه",
        token: q.token,
        idempotencyKey: prefix + "zero-settlement",
      });
      expect(r.status, JSON.stringify(r.data)).toBe(200);
      await approve(r.data.request.id);
      const settled = (await req("/loans/" + l.id)).data;
      expect(settled.remaining).toBe("0");
      expect(settled.settlements[0].paymentId).toBeNull();
      const reversed = await req(
        "/settlements/" + settled.settlements[0].id + "/reverse",
        { reason: "برگشت تسویه بدون وجه" },
      );
      expect(reversed.status, JSON.stringify(reversed.data)).toBe(200);
      expect((await req("/loans/" + l.id)).data.remaining).toBe(q.gross);
      expect(
        (
          await req("/settlements/" + settled.settlements[0].id + "/reverse", {
            reason: "تکرار",
          })
        ).status,
      ).toBe(400);
    } finally {
      await settings({ penaltyFirst: true, settlementPenaltyWaiverPercent: 0 });
    }
  });
  test("a stale settlement quote is rejected after policy changes", async () => {
    const l = await loan({ firstDue: addJalaliMonths(today(), 1) }),
      q = (
        await req("/loans/" + l.id + "/settlement-quote", {
          effectiveOn: today(),
        })
      ).data;
    await settings({ settlementRebatePercent: 50 });
    const r = await req("/loans/" + l.id + "/settlements", {
      effectiveOn: today(),
      token: q.token,
      reason: "آزمون پیش‌نمایش قدیمی",
      idempotencyKey: prefix + "stale",
    });
    expect(r.status).toBe(409);
    await settings({ settlementRebatePercent: 100 });
  });
  test("amendment creates a new version; original schedule is retained", async () => {
    const l = await loan(),
      r = await req("/loans/" + l.id + "/amend", {
        principal: "900000",
        annualRate: 0,
        interestMethod: "ZERO",
        count: 6,
        firstDue: today(),
        issuedOn: addJalaliMonths(today(), -1),
        reason: "اصلاح قرارداد اولیه",
      });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    const next = (await req("/loans/" + l.id)).data;
    expect(next.revision).toBe(2);
    expect(next.installments).toHaveLength(6);
    expect(next.historicalInstallments).toHaveLength(3);
    expect(next.revisions).toHaveLength(2);
    const p = await req("/payments", {
      loanId: l.id,
      installmentIds: [next.installments[0].id],
      paidOn: today(),
      amount: "1000",
      method: "POS",
      idempotencyKey: prefix + "amended-pay",
    });
    expect(p.status).toBe(200);
    expect(
      (
        await req("/loans/" + l.id + "/amend", {
          principal: "500000",
          count: 2,
          firstDue: today(),
          reason: "بدون برگشت دریافت",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await req(
          "/payments/" + p.data.id + "/metadata",
          {
            method: "CARD_TRANSFER",
            reference: "UPDATED",
            note: "توضیح جدید",
            reason: "اصلاح نوع دریافت",
          },
          cookie,
          "PATCH",
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await db.document.findFirstOrThrow({
          where: { kind: "PAYMENT_METADATA_CORRECTED", entityId: p.data.id },
        })
      ).before,
    ).toBeTruthy();
  });
  test("follow-up correction inserts a new record and preserves the original", async () => {
    const f = await req(
      "/loans/" + late.id + "/follow-ups",
      {
        contactType: "CALL",
        outcome: "PROMISE",
        note: "وعده اول",
        promisedOn: today(),
        promisedAmount: "50000",
        nextOn: addDays(today(), 1),
        status: "OPEN",
      },
      opCookie,
    );
    expect(f.status).toBe(200);
    const second = await req(
      "/loans/" + late.id + "/follow-ups",
      {
        contactType: "CALL",
        outcome: "CONTACTED",
        note: "پیگیری انجام شد",
        status: "DONE",
        replacesId: f.data.id,
        changeReason: "ثبت نتیجه نهایی",
      },
      opCookie,
    );
    expect(second.status).toBe(200);
    expect(
      (await db.followUp.findUniqueOrThrow({ where: { id: f.data.id } })).note,
    ).toBe("وعده اول");
    await expect(
      Promise.resolve(
        db.followUp.update({
          where: { id: f.data.id },
          data: { note: "rewrite" },
        }),
      ),
    ).rejects.toThrow();
  });
});
describe("Excel/CSV import", () => {
  test("preview rolls back provisional records; erroneous files cannot partially commit", async () => {
    const phone =
      "0918" + String(Math.floor(Math.random() * 10000000)).padStart(7, "0");
    const batch = await csvBatch(
      "MEMBERS",
      `نام و نام خانوادگی,شماره همراه\n${prefix} valid,${phone}\n${prefix} invalid,123`,
    );
    const p = await preview(batch);
    expect(p.preview.errors).toBe(1);
    expect(
      await db.member.count({ where: { fullName: prefix + " valid" } }),
    ).toBe(0);
    expect((await req("/imports/" + batch.id + "/commit", {})).status).toBe(
      400,
    );
  });
  test("reads a real xlsx, maps columns, preserves the source and is idempotent", async () => {
    const wb = new ExcelJS.Workbook();
    const sh = wb.addWorksheet("data");
    sh.addRow(["نام و نام خانوادگی", "شماره همراه", "شناسه قبلی فرد"]);
    sh.addRow([
      prefix + " imported",
      "091" + String(Math.floor(Math.random() * 100000000)).padStart(8, "0"),
      prefix + "member",
    ]);
    const f = new FormData();
    f.set("kind", "MEMBERS");
    f.set(
      "file",
      new File([(await wb.xlsx.writeBuffer()) as any], prefix + ".xlsx"),
    );
    const batch = (await req("/imports", f)).data;
    const p = await preview(batch);
    expect(p.preview.errors, JSON.stringify(p.preview)).toBe(0);
    expect(p.preview.created).toBe(1);
    expect((await req("/imports/" + batch.id + "/commit", {})).status).toBe(
      200,
    );
    expect(
      (await req("/imports/" + batch.id + "/commit", {})).data.status,
    ).toBe("COMMITTED");
    expect(
      await db.member.count({ where: { externalId: prefix + "member" } }),
    ).toBe(1);
    const source = await req("/imports/" + batch.id + "/source");
    expect(source.status).toBe(200);
    expect(new Uint8Array(source.data).byteLength).toBeGreaterThan(100);
  });
  test("imports historical loans and exact schedules without discarding generated versions", async () => {
    const key = prefix + "loan",
      first = addJalaliMonths(today(), -2),
      issue = addDays(first, -10);
    const b = await csvBatch(
      "LOANS",
      `شماره قبلی وام,کد ملی یا همراه فرد,مبلغ وام ریال,تعداد اقساط,تاریخ صدور,اولین سررسید,روش سود\n${key},${prefix}member,300000,3,${issue},${first},ZERO`,
    );
    const p = await preview(b);
    expect(p.preview.errors, JSON.stringify(p.preview)).toBe(0);
    expect((await req("/imports/" + b.id + "/commit", {})).status).toBe(200);
    const sch = await csvBatch(
      "INSTALLMENTS",
      `شماره قبلی یا فعلی وام,ردیف قسط,سررسید,مبلغ قسط ریال,سهم اصل ریال,سهم سود ریال\n${key},1,${first},150000,100000,50000\n${key},2,${addJalaliMonths(first, 1)},150000,100000,50000\n${key},3,${addJalaliMonths(first, 2)},150000,100000,50000`,
    );
    const sp = await preview(sch);
    expect(sp.preview.errors, JSON.stringify(sp.preview)).toBe(0);
    expect((await req("/imports/" + sch.id + "/commit", {})).status).toBe(200);
    const l = await db.loan.findUniqueOrThrow({ where: { externalId: key } }),
      view = (await req("/loans/" + l.id)).data;
    expect(view.interestMethod).toBe("CUSTOM");
    expect(view.total).toBe("450000");
    expect(view.historicalInstallments).toHaveLength(3);
  });
  test("imports receipts chronologically, records receipt method and avoids historical SMS", async () => {
    const key = prefix + "loan",
      l = await db.loan.findUniqueOrThrow({ where: { externalId: key } }),
      first = addJalaliMonths(today(), -2);
    const b = await csvBatch(
      "PAYMENTS",
      `شناسه قبلی دریافت,شماره قبلی یا فعلی وام,شماره اقساط,تاریخ پرداخت,مبلغ دریافت ریال,نوع دریافت\n${prefix}p2,${key},1,${addDays(first, 2)},10000,CASH\n${prefix}p1,${key},1,${first},10000,CARD_TRANSFER`,
    );
    const p = await preview(b);
    expect(p.preview.errors, JSON.stringify(p.preview)).toBe(0);
    expect((await req("/imports/" + b.id + "/commit", {})).status).toBe(200);
    const payments = await db.payment.findMany({ where: { loanId: l.id } });
    expect(payments).toHaveLength(2);
    expect(payments.map((x) => x.method).sort()).toEqual([
      "CARD_TRANSFER",
      "CASH",
    ]);
    expect(await db.smsMessage.count({ where: { loanId: l.id } })).toBe(0);
  });
});
describe("object storage and reminders", () => {
  test("S3 configuration is optional and no credentials are returned", async () => {
    delete process.env.S3_BUCKET;
    expect((await req("/services")).data.storage.configured).toBe(false);
    const f = new FormData();
    f.set("entityType", "MEMBER");
    f.set("entityId", memberId);
    f.set(
      "file",
      new File(["%PDF-1.7 test"], "evidence.pdf", { type: "application/pdf" }),
    );
    expect((await req("/attachments", f)).status).toBe(503);
  });
  test("uploads/downloads using the native S3 protocol and retains archived objects", async () => {
    const objects = new Map<string, { body: Uint8Array; type: string }>(),
      calls: string[] = [];
    const server = Bun.serve({
      port: 0,
      async fetch(r) {
        const key = new URL(r.url).pathname;
        calls.push(r.method);
        if (r.method === "PUT") {
          objects.set(key, {
            body: new Uint8Array(await r.arrayBuffer()),
            type: r.headers.get("content-type") ?? "application/octet-stream",
          });
          return new Response("", { headers: { ETag: '"fixture-etag"' } });
        }
        const o = objects.get(key);
        if (!o) return new Response("missing", { status: 404 });
        return new Response(
          r.method === "HEAD" ? null : new Uint8Array(o.body).buffer,
          {
            headers: {
              "Content-Type": o.type,
              "Content-Length": String(o.body.length),
              ETag: '"fixture-etag"',
              "Last-Modified": new Date().toUTCString(),
            },
          },
        );
      },
    });
    Object.assign(process.env, {
      S3_ENDPOINT: `http://127.0.0.1:${server.port}`,
      S3_BUCKET: "test-bucket",
      S3_REGION: "us-east-1",
      S3_ACCESS_KEY_ID: "fixture-key",
      S3_SECRET_ACCESS_KEY: "fixture-secret",
      S3_FORCE_PATH_STYLE: "true",
    });
    try {
      const f = new FormData();
      f.set("entityType", "MEMBER");
      f.set("entityId", memberId);
      f.set(
        "file",
        new File(["%PDF-1.7 test evidence"], "evidence.pdf", {
          type: "application/pdf",
        }),
      );
      const r = await req("/attachments", f);
      expect(r.status, JSON.stringify(r.data)).toBe(200);
      expect(r.data.status).toBe("READY");
      expect(
        (await req("/attachments/" + r.data.id + "/download")).status,
      ).toBe(200);
      expect(
        (
          await req("/attachments/" + r.data.id + "/archive", {
            reason: "مدرک جایگزین شد",
          })
        ).status,
      ).toBe(200);
      expect(
        (await req("/attachments/" + r.data.id + "/download")).status,
      ).toBe(200);
      expect(objects.size).toBe(1);
      expect(calls).not.toContain("DELETE");
      expect(JSON.stringify((await req("/services")).data)).not.toContain(
        "fixture-secret",
      );
    } finally {
      server.stop(true);
      delete process.env.S3_BUCKET;
    }
  });
  test("disabled SMS does not queue real sends; log mode is explicitly simulated", async () => {
    delete process.env.SMS_API_KEY;
    process.env.SMS_PROVIDER = "disabled";
    const l = await loan();
    expect(
      (
        await req("/loans/" + l.id + "/reminders", {
          installmentId: l.installments[0].id,
          reason: "یادآوری",
          idempotencyKey: prefix + "sms-disabled",
        })
      ).status,
    ).toBe(400);
    process.env.SMS_PROVIDER = "log";
    await settings({ smsEnabled: true, smsAutomaticReminders: true, smsHour: 0, smsOverdueEveryDays: 1 });
    const r = await req("/loans/" + l.id + "/reminders", {
      installmentId: l.installments[0].id,
      reason: "یادآوری آزمایشی",
      idempotencyKey: prefix + "sms",
    });
    expect(r.status).toBe(200);
    await dispatchSms();
    const message = await db.smsMessage.findUniqueOrThrow({
      where: { id: r.data.id },
      include: { deliveries: true },
    });
    expect(message.status).toBe("SIMULATED");
    expect(message.deliveries).toHaveLength(1);
    await dispatchSms();
    expect(
      (await db.smsMessage.findUniqueOrThrow({ where: { id: r.data.id } }))
        .attempts,
    ).toBe(1);
    await planReminders();
    const total = await db.smsMessage.count();
    await planReminders();
    expect(await db.smsMessage.count()).toBe(total);
  });
  test("custom reminder days, Tehran minute, duplicate prevention and total cap", async () => {
    process.env.SMS_PROVIDER = "log";
    await settings({ smsEnabled: true, smsAutomaticReminders: true, smsReminderDays: "۳، ۱، ۰، ۱",
      smsOverdueMode: "DAYS", smsOverdueDays: "۱، ۲، ۳", smsMaxReminders: 4,
      smsHour: 9, smsMinute: 30 });
    const saved = await db.settings.findUniqueOrThrow({ where: { id: 1 } });
    expect(saved.smsReminderDays).toEqual([0, 1, 3]);
    const l = await loan({ firstDue: addDays(today(), 3), count: 1,
      annualRate: 0, penaltyRate: 0 });
    const at = (days: number, time = "09:30") => new Date(`${addDays(today(), days)}T${time}:00+03:30`);
    const messages = () => db.smsMessage.findMany({ where: { loanId: l.id, kind: { in: ["REMINDER", "OVERDUE"] } }, orderBy: { createdAt: "asc" } });
    await planReminders(at(0, "09:29"));
    expect(await messages()).toHaveLength(0);
    await Promise.all([planReminders(at(0)), planReminders(at(0))]);
    expect(await messages()).toHaveLength(1);
    expect((await messages())[0].text).toContain("سررسید می‌شود");
    await planReminders(at(1)); // two days before due: not selected
    expect(await messages()).toHaveLength(1);
    for (const offset of [2, 3, 4, 5, 6]) await planReminders(at(offset));
    const rows = await messages();
    expect(rows).toHaveLength(4); // three reminder days and first overdue day
    expect(rows.filter((r) => r.kind === "OVERDUE")).toHaveLength(1);
    expect(rows[2].text).toContain("سررسید شده است");
    await settings({ smsMaxReminders: 0 });
    await planReminders(at(5));
    expect(await messages()).toHaveLength(5);
    await planReminders(at(7)); // fourth overdue day is not selected
    expect(await messages()).toHaveLength(5);
    await settings({ smsHour: 0, smsMinute: 0 });
    for (let batch = 0; batch < 20; batch++) {
      if (!(await messages()).some((r) => r.status === "QUEUED")) break;
      await dispatchSms();
    }
    const future = (await messages()).filter((r) => !r.idempotencyKey.includes(`scheduled:${today()}:`));
    expect(future.every((r) => r.status === "SKIPPED")).toBe(true);
  });
  test("automatic reminders can be paused without blocking manual SMS", async () => {
    process.env.SMS_PROVIDER = "log";
    const noon = new Date(`${today()}T12:00:00+03:30`);
    const l = await loan({ count: 1, firstDue: today(), annualRate: 0, penaltyRate: 0 });
    await settings({ smsEnabled: true, smsAutomaticReminders: false, smsReminderDays: [0], smsHour: 9, smsMinute: 0, smsMaxReminders: 0 });
    expect(await planReminders(noon)).toMatchObject({ queued: 0, disabled: true });
    await settings({ smsAutomaticReminders: true });
    await planReminders(noon);
    const automatic = await db.smsMessage.findFirstOrThrow({ where: { loanId: l.id, kind: "REMINDER" } });
    await settings({ smsAutomaticReminders: false });
    const direct = await req(`/loans/${l.id}/messages`, { text: "ارسال دستی در زمان توقف خودکار", reason: "تست توقف", idempotencyKey: crypto.randomUUID() });
    expect(direct.status).toBe(200);
    // A paused automatic backlog must not occupy the dispatch batch ahead of manual messages.
    for (let batch = 0; batch < 20; batch++) {
      await dispatchSms(undefined, noon);
      if ((await db.smsMessage.findUniqueOrThrow({ where: { id: direct.data.id } })).status === "SIMULATED") break;
    }
    expect((await db.smsMessage.findUniqueOrThrow({ where: { id: direct.data.id } })).status).toBe("SIMULATED");
    expect(await db.smsMessage.findUnique({ where: { id: automatic.id } })).toMatchObject({ status: "QUEUED", attempts: 0 });
    expect(await planReminders(noon)).toMatchObject({ queued: 0, disabled: true });
    await settings({ smsAutomaticReminders: true });
    await planReminders(noon);
    expect(await db.smsMessage.count({ where: { loanId: l.id, kind: "REMINDER" } })).toBe(1);
    for (let batch = 0; batch < 20; batch++) {
      await dispatchSms(undefined, noon);
      if ((await db.smsMessage.findUniqueOrThrow({ where: { id: automatic.id } })).status === "SIMULATED") break;
    }
    expect((await db.smsMessage.findUniqueOrThrow({ where: { id: automatic.id } })).status).toBe("SIMULATED");
    await settings({ smsAutomaticReminders: false });
  });
  test("arrears bands use calendar age rather than penalty grace and settings cannot override them", async () => {
    const l = await loan({ count: 1, firstDue: today(), annualRate: 0, penaltyRate: 0, graceDays: 365 });
    for (const [days, category] of [[59,"جاری"],[60,"سررسید گذشته"],[179,"سررسید گذشته"],[180,"معوق"],[539,"معوق"],[540,"مشکوک‌الوصول"]] as const) {
      const row = viewLoan(await getLoan(l.id), addDays(today(), days)).installments[0];
      expect(row.daysPastDue).toBe(days);
      expect(row.arrearsCategory).toBe(category);
      if (days < 365) expect(row.lateDays).toBe(0);
    }
    await settings({ overdueDays: 1, doubtfulDays: 2 });
    const saved = await db.settings.findUniqueOrThrow({ where: { id: 1 } });
    expect(saved.overdueDays).toBe(180);
    expect(saved.doubtfulDays).toBe(540);
  });
  test("invalid scheduling settings are rejected without changing saved values", async () => {
    for (const patch of [
      { smsReminderDays: "۱، نامعتبر" }, { smsReminderDays: [61] },
      { smsOverdueDays: [0] }, { smsOverdueMode: "UNKNOWN" },
      { smsMinute: 60 }, { smsMaxReminders: -1 }, { smsOverdueDays: Array(61).fill(1) },
    ]) {
      const before = await db.settings.findUniqueOrThrow({ where: { id: 1 } });
      const response = await req("/settings", { ...before, ...patch }, cookie, "PUT");
      expect(response.status).toBe(400);
      expect(await db.settings.findUniqueOrThrow({ where: { id: 1 } })).toEqual(before);
    }
  });
  test("direct custom messages use the loan recipient and are idempotent", async () => {
    process.env.SMS_PROVIDER = "log";
    await settings({ smsEnabled: true });
    const l = await loan();
    const payload = { text: "پیام دلخواه برای پیگیری پرداخت", reason: "پیگیری مستقیم",
      idempotencyKey: prefix + "direct", phone: "09121111111" };
    const result = await req(`/loans/${l.id}/messages`, payload, opCookie);
    expect(result.status).toBe(200);
    expect(result.data.kind).toBe("DIRECT");
    expect(result.data.phone).toBe(l.member.phone);
    expect((await req(`/loans/${l.id}/messages`, payload, opCookie)).data.id).toBe(result.data.id);
    expect((await req(`/loans/${l.id}/messages`, { ...payload, text: "changed" }, opCookie)).status).toBe(400);
    for (const text of [" ", "x".repeat(1001)])
      expect((await req(`/loans/${l.id}/messages`, { ...payload, text, idempotencyKey: crypto.randomUUID() })).status).toBe(400);
    await dispatchSms();
    const history = await req(`/sms?loanId=${l.id}`);
    expect(history.data).toHaveLength(1);
    expect(history.data[0]).toMatchObject({ id: result.data.id, status: "SIMULATED", text: withSmsOptOut(payload.text) });
    expect(await db.document.count({ where: { kind: "SMS_DIRECT_REQUESTED", entityId: result.data.id } })).toBe(1);
  });
  test("delivery tracking separates carrier acceptance from handset delivery", async () => {
    process.env.SMS_PROVIDER = "kavenegar";
    process.env.SMS_API_KEY = "fixture-key";
    await settings({ smsEnabled: true });
    const l = await loan();
    const r = await req(`/loans/${l.id}/messages`, { text: "پیام تست تحویل", reason: "آزمون", idempotencyKey: crypto.randomUUID() });
    expect(r.status).toBe(200);
    await db.smsMessage.update({ where: { id: r.data.id }, data: { availableAt: new Date(0) } });
    let called = false;
    const deliver = async () => { called = true; return { status: "SENT" as const, providerId: "987654321", detail: "accepted" }; };
    expect(await dispatchSms(deliver, new Date(`${today()}T22:00:00+03:30`))).toMatchObject({ processed: 0, deferred: true });
    expect(called).toBe(false);
    expect((await db.smsMessage.findUniqueOrThrow({ where: { id: r.data.id } })).attempts).toBe(0);
    const deferredAt = new Date(`${addDays(today(), 1)}T07:00:00+03:30`);
    await dispatchSms(async () => { throw Object.assign(new Error("ارسال به صبح موکول شد"), { availableAt: deferredAt }); }, new Date(`${today()}T12:00:00+03:30`));
    expect(await db.smsMessage.findUnique({ where: { id: r.data.id } })).toMatchObject({ status: "RETRY", attempts: 0, availableAt: deferredAt });
    await db.smsMessage.update({ where: { id: r.data.id }, data: { availableAt: new Date(0) } });
    await dispatchSms(deliver, new Date(`${today()}T12:00:00+03:30`));
    let code = 100;
    const statuses = async (ids: string[]) => {
      expect(ids).toContain("987654321");
      return [{ messageid: 987654321, status: code, statustext: code === 5 ? "ارسال به مخابرات" : "تحویل شد" }];
    };
    await syncSmsDelivery(statuses);
    expect(await db.smsMessage.findUnique({ where: { id: r.data.id } })).toMatchObject({ status: "SENT", deliveryStatus: "UNCONFIRMED", providerStatus: 100 });
    // Recover records that the previous release prematurely marked INVALID.
    await db.smsMessage.update({ where: { id: r.data.id }, data: { deliveryStatus: "INVALID", deliveryCheckedAt: new Date(0) } });
    code = 5;
    await syncSmsDelivery(statuses);
    expect(await db.smsMessage.findUnique({ where: { id: r.data.id } })).toMatchObject({ status: "SENT", deliveryStatus: "PENDING", providerStatus: 5 });
    expect(await syncSmsDelivery(async () => { throw new Error("cooldown must prevent fetch"); })).toEqual({ checked: 0, changed: 0 });
    await db.smsMessage.update({ where: { id: r.data.id }, data: { deliveryCheckedAt: new Date(0) } });
    await syncSmsDelivery(statuses);
    expect(await db.smsAttempt.count({ where: { messageId: r.data.id, status: "DELIVERY_PENDING" } })).toBe(1);
    await db.smsMessage.update({ where: { id: r.data.id }, data: { deliveryCheckedAt: new Date(0) } });
    await expect(syncSmsDelivery(async () => { throw new Error("provider unavailable"); })).rejects.toThrow("provider unavailable");
    expect((await db.smsMessage.findUniqueOrThrow({ where: { id: r.data.id } })).deliveryStatus).toBe("PENDING");
    code = 10;
    await syncSmsDelivery(statuses);
    expect((await req(`/sms?loanId=${l.id}`)).data[0]).toMatchObject({ status: "SENT", deliveryStatus: "DELIVERED", providerStatus: 10 });
    expect(await syncSmsDelivery(async () => { throw new Error("terminal states must not fetch"); })).toEqual({ checked: 0, changed: 0 });
    expect(await db.smsAttempt.count({ where: { messageId: r.data.id, status: "DELIVERY_DELIVERED" } })).toBe(1);
    process.env.SMS_PROVIDER = "log";
    delete process.env.SMS_API_KEY;
  });
  test("voiding a receipt cancels its queued confirmation with a document", async () => {
    process.env.SMS_PROVIDER = "log";
    await settings({ smsEnabled: true, smsPaymentConfirmation: true });
    const l = await loan({
      count: 1,
      interestMethod: "ZERO",
      firstDue: addJalaliMonths(today(), 1),
    });
    const p = await req("/payments", {
      loanId: l.id,
      installmentIds: [l.installments[0].id],
      amount: "10000",
      paidOn: today(),
      idempotencyKey: prefix + "sms-receipt",
    });
    expect(p.status).toBe(200);
    const message = await db.smsMessage.findUniqueOrThrow({
      where: { idempotencyKey: "payment:" + p.data.id },
    });
    expect(message.status).toBe("QUEUED");
    const r = await req("/requests", {
      kind: "VOID_PAYMENT",
      targetId: p.data.id,
      reason: "برگشت پیش از ارسال پیامک",
    });
    await approve(r.data.id);
    expect(
      (await db.smsMessage.findUniqueOrThrow({ where: { id: message.id } }))
        .status,
    ).toBe("CANCELLED");
    expect(
      await db.document.count({
        where: { kind: "SMS_CANCELLED", entityId: message.id },
      }),
    ).toBe(1);
  });
  test("HTTP adapter can be configured without exposing its token", async () => {
    let called = false;
    const server = Bun.serve({
      port: 0,
      async fetch(r) {
        const b = (await r.json()) as any;
        called =
          r.headers.get("authorization") === "Bearer test-token" &&
          b.to === "09120000000" &&
          b.idempotencyKey === "test-id";
        return Response.json({ id: "provider-fixture-id" });
      },
    });
    process.env.SMS_PROVIDER = "http";
    process.env.SMS_HTTP_URL = `http://127.0.0.1:${server.port}`;
    process.env.SMS_HTTP_TOKEN = "test-token";
    try {
      const result = await sendSms({
        id: "test-id",
        phone: "09120000000",
        text: "fixture",
      }, new Date(`${today()}T12:00:00+03:30`));
      expect(result.status).toBe("SENT");
      expect(called).toBe(true);
    } finally {
      server.stop(true);
    }
  });
});
