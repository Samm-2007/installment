import { beforeAll, afterAll, describe, test, expect } from "bun:test";
import { app } from "../src";
import { db } from "../src/db";
import { addJalaliMonths, today } from "@mehran/domain";
if (
  new URL(process.env.DATABASE_URL!).searchParams.get("schema") !==
  "integration_test"
)
  throw new Error(
    "Use bun run test:integration; never run integration tests on the application schema",
  );
const prefix = crypto.randomUUID().slice(0, 8);
let adminCookie = "",
  operatorCookie = "",
  memberId = "",
  loanId = "",
  firstId = "",
  secondId = "",
  paymentId = "",
  adminId = "",
  operatorId = "";
async function request(
  path: string,
  body?: unknown,
  cookie = adminCookie,
  method?: string,
) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (cookie) headers.cookie = cookie;
  const res = await app.handle(
    new Request("http://localhost" + path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return {
    status: res.status,
    data: (await res.json()) as any,
    headers: res.headers,
  };
}
beforeAll(async () => {
  await db.settings.upsert({
    where: { id: 1 },
    create: { id: 1 },
    update: {
      annualRate: 18,
      penaltyRate: 6,
      penaltyMode: "COMPOUND",
      graceDays: 0,
      penaltyFirst: true,
      allowPenaltyOverride: false,
    },
  });
  const a = await db.user.create({
    data: {
      name: "Integration admin",
      username: "admin-" + prefix,
      passwordHash: await Bun.password.hash("Integration@1405"),
      role: "ADMIN",
    },
  });
  adminId = a.id;
  const o = await db.user.create({
    data: {
      name: "Integration operator",
      username: "op-" + prefix,
      passwordHash: await Bun.password.hash("Integration@1405"),
      role: "OPERATOR",
    },
  });
  operatorId = o.id;
  const ar = await request(
    "/api/auth/login",
    { username: a.username, password: "Integration@1405" },
    "",
  );
  adminCookie = ar.headers.get("set-cookie")!.split(";")[0];
  const or = await request(
    "/api/auth/login",
    { username: o.username, password: "Integration@1405" },
    "",
  );
  operatorCookie = or.headers.get("set-cookie")!.split(";")[0];
});
afterAll(async()=>{await db.$disconnect()});
describe("API / real PostgreSQL", () => {
  test("requires authentication and rejects bad credentials", async () => {
    expect((await request("/api/bootstrap", undefined, "")).status).toBe(401);
    expect(
      (
        await request(
          "/api/auth/login",
          { username: "none", password: "bad" },
          "",
        )
      ).status,
    ).toBe(401);
  });
  test("rejects cross-origin mutations", async () => {
    const res = await app.handle(
      new Request("http://localhost/api/members", {
        method: "POST",
        headers: {
          origin: "https://untrusted.example",
          cookie: adminCookie,
          "content-type": "application/json",
        },
        body: "{}",
      }),
    );
    expect(res.status).toBe(403);
  });
  test("creates and validates a member", async () => {
    const bad = await request("/api/members", { fullName: "bad", phone: "12" });
    expect(bad.status).toBe(400);
    const r = await request(
      "/api/members",
      {
        fullName: "عضو " + prefix,
        phone: "09120000111",
        nationalId: "",
        guarantor: "ضامن نمونه",
      },
      operatorCookie,
    );
    expect(r.status).toBe(200);
    memberId = r.data.id;
  });
  test("creates Jalali schedules and zero-interest contract", async () => {
    const r = await request(
      "/api/loans",
      {
        memberId,
        principal: "300000",
        count: 3,
        interestMethod: "ZERO",
        firstDue: today(),
      },
      operatorCookie,
    );
    expect(r.status).toBe(200);
    loanId = r.data.id;
    const l = await request("/api/loans/" + loanId);
    expect(l.data.total).toBe("300000");
    expect(Number(l.data.annualRate)).toBe(0);
    expect(l.data.installments).toHaveLength(3);
    firstId = l.data.installments[0].id;
    secondId = l.data.installments[1].id;
  });
  test("prevents settings updates by operator", async () => {
    const boot = await request("/api/bootstrap");
    expect(
      (
        await request(
          "/api/settings",
          boot.data.settings,
          operatorCookie,
          "PUT",
        )
      ).status,
    ).toBe(403);
    expect(boot.data.user.passwordHash).toBeUndefined();
    expect(boot.data.users[0].passwordHash).toBeUndefined();
  });
  test("rejects invalid selections and overpayment", async () => {
    expect(
      (
        await request("/api/payments/quote", {
          loanId,
          installmentIds: [firstId, firstId],
          paidOn: today(),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request("/api/payments", {
          loanId,
          installmentIds: [firstId],
          paidOn: today(),
          amount: "100001",
          idempotencyKey: prefix + "too-much",
        })
      ).status,
    ).toBe(400);
  });
  test("partial payment leaves exact outstanding balance", async () => {
    const r = await request(
      "/api/payments",
      {
        loanId,
        installmentIds: [firstId],
        paidOn: today(),
        amount: "30000",
        idempotencyKey: prefix + "partial",
      },
      operatorCookie,
    );
    expect(r.status).toBe(200);
    paymentId = r.data.id;
    const l = (await request("/api/loans/" + loanId)).data;
    expect(l.installments[0].base).toBe("70000");
    expect(l.installments[0].status).toBe("PARTIAL");
    expect(l.remaining).toBe("270000");
  });
  test("duplicate retries are idempotent and changed payload is rejected", async () => {
    const body = {
      loanId,
      installmentIds: [firstId],
      paidOn: today(),
      amount: "30000",
      idempotencyKey: prefix + "partial",
    };
    const r = await request("/api/payments", body, operatorCookie);
    expect(r.data.id).toBe(paymentId);
    expect(
      await db.payment.count({
        where: { idempotencyKey: body.idempotencyKey },
      }),
    ).toBe(1);
    expect(
      (
        await request(
          "/api/payments",
          { ...body, amount: "40000" },
          operatorCookie,
        )
      ).status,
    ).toBe(409);
  });
  test("allocates one payment across selected installments", async () => {
    const r = await request(
      "/api/payments",
      {
        loanId,
        installmentIds: [firstId, secondId],
        paidOn: today(),
        amount: "170000",
        reference: "MULTI",
        idempotencyKey: prefix + "multi",
      },
      operatorCookie,
    );
    expect(r.status).toBe(200);
    paymentId = r.data.id;
    const rows = (await request("/api/loans/" + loanId)).data.installments;
    expect(rows[0].status).toBe("PAID");
    expect(rows[1].status).toBe("PAID");
    expect(rows[2].base).toBe("100000");
  });
  test("rejected cancellation leaves the receipt active; operators cannot review", async () => {
    const r = await request(
      "/api/requests",
      { kind: "VOID_PAYMENT", targetId: paymentId, reason: "درخواست آزمایشی" },
      operatorCookie,
    );
    expect(r.status).toBe(200);
    expect(
      (
        await request(
          "/api/requests/" + r.data.id + "/review",
          { status: "APPROVED" },
          operatorCookie,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await request("/api/requests/" + r.data.id + "/review", {
          status: "REJECTED",
          note: "حفظ دریافت",
        })
      ).status,
    ).toBe(200);
    expect(
      (await db.payment.findUniqueOrThrow({ where: { id: paymentId } }))
        .voidedAt,
    ).toBeNull();
  });
  test("approved cancellation restores balances and keeps a full audit trail", async () => {
    const r = await request(
      "/api/requests",
      { kind: "VOID_PAYMENT", targetId: paymentId, reason: "اصلاح دریافت" },
      operatorCookie,
    );
    expect(
      (
        await request("/api/requests/" + r.data.id + "/review", {
          status: "APPROVED",
        })
      ).status,
    ).toBe(200);
    const l = (await request("/api/loans/" + loanId)).data;
    expect(l.remaining).toBe("270000");
    expect(
      l.payments.find((p: any) => p.id === paymentId).voidedAt,
    ).not.toBeNull();
    expect(
      await db.audit.count({
        where: { action: "REQUEST_APPROVED", targetId: paymentId },
      }),
    ).toBe(1);
    expect(
      (
        await request("/api/requests/" + r.data.id + "/review", {
          status: "APPROVED",
        })
      ).status,
    ).toBe(409);
  });
  test("serializes concurrent payments to prevent double collection", async () => {
    const r = await request("/api/loans", {
      memberId,
      principal: "100000",
      count: 1,
      interestMethod: "ZERO",
      firstDue: today(),
    });
    const l = (await request("/api/loans/" + r.data.id)).data;
    const body = {
      loanId: l.id,
      installmentIds: [l.installments[0].id],
      paidOn: today(),
      amount: "100000",
    };
    const results = await Promise.all([
      request("/api/payments", { ...body, idempotencyKey: prefix + "race1" }),
      request("/api/payments", { ...body, idempotencyKey: prefix + "race2" }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect((await request("/api/loans/" + l.id)).data.remaining).toBe("0");
  });
  test("snapshots contract rates when global settings change", async () => {
    const l = await request("/api/loans", {
      memberId,
      principal: "1000000",
      count: 12,
      interestMethod: "FLAT",
      firstDue: today(),
    });
    const boot = (await request("/api/bootstrap")).data;
    expect(
      (
        await request(
          "/api/settings",
          {
            ...boot.settings,
            annualRate: 24,
            penaltyRate: 8,
            allowPenaltyOverride: true,
          },
          adminCookie,
          "PUT",
        )
      ).status,
    ).toBe(200);
    const old = (await request("/api/loans/" + l.data.id)).data;
    expect(Number(old.annualRate)).toBe(18);
    expect(Number(old.penaltyRate)).toBe(6);
    const preview = await request("/api/loans/preview", {
      principal: "1000000",
      count: 12,
      interestMethod: "FLAT",
      firstDue: today(),
    });
    expect(
      preview.data.reduce((s: number, i: any) => s + Number(i.interest), 0),
    ).toBe(240000);
  });
  test("manual late-day override requires reason and can reconcile a late installment", async () => {
    const r = await request("/api/loans", {
      memberId,
      principal: "100000",
      count: 1,
      interestMethod: "ZERO",
      firstDue: addJalaliMonths(today(), -1),
    });
    const l = (await request("/api/loans/" + r.data.id)).data;
    expect(Number(l.penalty)).toBeGreaterThan(0);
    const body = {
      loanId: l.id,
      installmentIds: [l.installments[0].id],
      paidOn: today(),
      amount: "100000",
      overrideDays: 0,
      idempotencyKey: prefix + "override",
    };
    expect((await request("/api/payments", body)).status).toBe(400);
    expect(
      (
        await request("/api/payments", {
          ...body,
          note: "بخشودگی آزمایشی دیرکرد",
        })
      ).status,
    ).toBe(200);
    expect((await request("/api/loans/" + l.id)).data.remaining).toBe("0");
  });
  test("cannot remove a member with a live loan", async () => {
    const r = await request("/api/requests", {
      kind: "DELETE_MEMBER",
      targetId: memberId,
      reason: "آزمایش کنترل حذف",
    });
    expect(
      (
        await request("/api/requests/" + r.data.id + "/review", {
          status: "APPROVED",
        })
      ).status,
    ).toBe(400);
    expect(
      (await db.member.findUniqueOrThrow({ where: { id: memberId } }))
        .deletedAt,
    ).toBeNull();
  });
  test("approves empty-loan/member removal and excludes archived records", async () => {
    const m = await request("/api/members", {
      fullName: "حذف " + prefix,
      phone: "09120000222",
    });
    const l = await request("/api/loans", {
      memberId: m.data.id,
      principal: "100000",
      count: 1,
      interestMethod: "ZERO",
      firstDue: today(),
    });
    const lr = await request(
      "/api/requests",
      {
        kind: "DELETE_LOAN",
        targetId: l.data.id,
        reason: "حذف وام آزمایشی بدون دریافت",
      },
      operatorCookie,
    );
    expect(
      (
        await request("/api/requests/" + lr.data.id + "/review", {
          status: "APPROVED",
        })
      ).status,
    ).toBe(200);
    expect((await request("/api/loans/" + l.data.id)).status).toBe(404);
    const mr = await request(
      "/api/requests",
      {
        kind: "DELETE_MEMBER",
        targetId: m.data.id,
        reason: "حذف پرونده آزمایشی",
      },
      operatorCookie,
    );
    expect(
      (
        await request("/api/requests/" + mr.data.id + "/review", {
          status: "APPROVED",
        })
      ).status,
    ).toBe(200);
    const boot = (await request("/api/bootstrap")).data;
    expect(boot.members.some((x: any) => x.id === m.data.id)).toBe(false);
    expect(boot.loans.some((x: any) => x.id === l.data.id)).toBe(false);
    expect(
      (await db.member.findUniqueOrThrow({ where: { id: m.data.id } }))
        .deletedAt,
    ).not.toBeNull();
  });
  test("cannot cancel an older receipt before later receipts", async () => {
    const l = await request("/api/loans", {
      memberId,
      principal: "100000",
      count: 1,
      interestMethod: "ZERO",
      firstDue: today(),
    });
    const loaded = (await request("/api/loans/" + l.data.id)).data;
    const b = {
      loanId: l.data.id,
      installmentIds: [loaded.installments[0].id],
      paidOn: today(),
      amount: "25000",
    };
    const first = await request("/api/payments", {
      ...b,
      idempotencyKey: prefix + "older",
    });
    expect(
      (
        await request("/api/payments", {
          ...b,
          idempotencyKey: prefix + "newer",
        })
      ).status,
    ).toBe(200);
    const r = await request("/api/requests", {
      kind: "VOID_PAYMENT",
      targetId: first.data.id,
      reason: "آزمون ترتیب لغو",
    });
    expect(
      (
        await request("/api/requests/" + r.data.id + "/review", {
          status: "APPROVED",
        })
      ).status,
    ).toBe(400);
    expect((await request("/api/loans/" + l.data.id)).data.remaining).toBe(
      "50000",
    );
  });
  test("prevents duplicate pending requests", async () => {
    const r = await request("/api/requests", {
      kind: "DELETE_MEMBER",
      targetId: memberId,
      reason: "درخواست تکراری",
    });
    expect(r.status).toBe(409);
  });
  test("exports records without password hashes or sessions", async () => {
    const r = await request("/api/backup");
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.data)).not.toContain("passwordHash");
    expect(r.data.sessions).toBeUndefined();
  });
});
