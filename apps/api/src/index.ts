import {
  amendLoan,
  amendmentPreview,
  requestFinancial,
  rescheduleLoan,
  reverseAdjustment,
  reverseZeroSettlement,
  recordFollowUp,
  settlementQuote,
  waiverQuote,
} from "./operations";
import {
  storageStatus,
  uploadAttachment,
  downloadAttachment,
  archiveAttachment,
  attachmentTarget,
} from "./storage";
import {
  smsStatus,
  queueManualReminder,
  queueDirectSms,
  syncSmsDelivery,
  changeSms,
  planReminders,
} from "./sms";
import {
  importFields,
  template,
  uploadImport,
  safeBatch,
  previewImport,
  commitImport,
} from "./imports";
import { operationalSettings } from "./settings";
import { Elysia } from "elysia";
import { createHash, randomBytes } from "node:crypto";
import { schedule } from "@mehran/domain";
import { db } from "./db";
import {
  admin,
  asDate,
  audit,
  createLoan,
  createPayment,
  fail,
  getLoan,
  HttpError,
  loanInclude,
  lock,
  num,
  obj,
  parseTerms,
  paymentQuote,
  publicUser,
  reviewRequest,
  text,
  viewLoan,
  memberData,
} from "./service";

const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const attempts = new Map<string, { count: number; until: number }>();
const allowedOrigins = (
  process.env.APP_ORIGIN ??
  "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080"
).split(",");
const app = new Elysia({ serve: { maxRequestBodySize: 25 * 1024 * 1024 } })
  .onError(({ error, set }) => {
    const e = error as any;
    set.status =
      e instanceof HttpError
        ? e.status
        : e.code === "P2002"
          ? 409
          : e.code === "P2025"
            ? 404
            : 500;
    if (Number(set.status) === 500) console.error(error);
    return {
      error:
        e instanceof HttpError
          ? e.message
          : e.code === "P2002"
            ? "این اطلاعات قبلاً ثبت شده است"
            : e.code === "P2025"
              ? "رکورد پیدا نشد"
              : "خطای داخلی؛ دوباره تلاش کنید",
    };
  })
  .onBeforeHandle(({ request, set }) => {
    set.headers["X-Content-Type-Options"] = "nosniff";
    set.headers["Cache-Control"] = "no-store";
    if (!["GET", "HEAD"].includes(request.method)) {
      const origin = request.headers.get("origin");
      if (origin && !allowedOrigins.includes(origin))
        fail("مبدأ درخواست مجاز نیست", 403);
    }
  })
  .get("/api/health", async () => {
    await db.$queryRaw`SELECT 1`;
    return { ok: true };
  })
  .post("/api/auth/login", async ({ body, cookie, request }) => {
    const b = obj(body),
      username = text(b.username, 80, true),
      password = text(b.password, 200, true);
    const key = username + ":" + (request.headers.get("x-real-ip") ?? "local"),
      limit = attempts.get(key);
    if (limit && limit.until > Date.now() && limit.count >= 10)
      fail("تلاش‌های ورود زیاد است؛ ۱۰ دقیقه بعد امتحان کنید", 429);
    const user = await db.user.findUnique({ where: { username } });
    if (
      !user ||
      !user.active ||
      !(await Bun.password.verify(password, user.passwordHash))
    ) {
      const old =
        limit && limit.until > Date.now()
          ? limit
          : { count: 0, until: Date.now() + 600000 };
      attempts.set(key, { ...old, count: old.count + 1 });
      fail("نام کاربری یا رمز عبور نادرست است", 401);
    }
    attempts.delete(key);
    const token = randomBytes(32).toString("hex");
    await db.session.create({
      data: {
        id: hash(token),
        userId: user!.id,
        expiresAt: new Date(Date.now() + 8 * 3600000),
      },
    });
    cookie.session.set({
      value: token,
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.SECURE_COOKIE === "true",
      path: "/",
    });
    return publicUser(user!);
  })
  .derive(async ({ cookie }) => {
    const value = cookie.session?.value;
    const session =
      typeof value === "string"
        ? await db.session.findUnique({
            where: { id: hash(value) },
            include: { user: true },
          })
        : null;
    return {
      user:
        session && session.expiresAt > new Date() && session.user.active
          ? session.user
          : null,
    };
  })
  .guard({}, (a) =>
    a
      .onBeforeHandle(({ user }) => {
        if (!user) fail("برای ادامه وارد شوید", 401);
      })
      .get("/api/auth/me", ({ user }) => publicUser(user!))
      .post("/api/auth/logout", async ({ cookie }) => {
        const token = cookie.session.value;
        if (typeof token === "string")
          await db.session.deleteMany({ where: { id: hash(token) } });
        cookie.session.remove();
        return { ok: true };
      })
      .post("/api/auth/password", async ({ user, body }) => {
        const b = obj(body);
        if (
          !(await Bun.password.verify(
            text(b.current, 200, true),
            user!.passwordHash,
          ))
        )
          fail("رمز فعلی نادرست است");
        const password = text(b.password, 200, true);
        if (password.length < 10) fail("رمز جدید باید حداقل ۱۰ نویسه باشد");
        await db.$transaction(async (tx) => {
          await tx.user.update({
            where: { id: user!.id },
            data: { passwordHash: await Bun.password.hash(password) },
          });
          await tx.session.deleteMany({ where: { userId: user!.id } });
          await audit(tx, user!.id, "PASSWORD_CHANGED", user!.id, {});
        });
        return { ok: true };
      })
      .get("/api/bootstrap", async ({ user }) => {
        const [settings, members, loans, requests, users] = await Promise.all([
          db.settings.findUniqueOrThrow({ where: { id: 1 } }),
          db.member.findMany({
            where: { deletedAt: null },
            orderBy: { createdAt: "desc" },
          }),
          db.loan.findMany({
            where: { deletedAt: null },
            include: loanInclude,
            orderBy: { number: "desc" },
          }),
          db.approval.findMany({
            include: {
              requester: { select: { name: true } },
              reviewer: { select: { name: true } },
            },
            orderBy: { createdAt: "desc" },
          }),
          user!.role === "ADMIN"
            ? db.user.findMany({ orderBy: { createdAt: "asc" } })
            : Promise.resolve([]),
        ]);
        return {
          user: publicUser(user!),
          settings,
          members,
          loans: loans.map((l) => viewLoan(l)),
          requests,
          users: users.map(publicUser),
          services: { storage: storageStatus(), sms: smsStatus() },
        };
      })
      .post("/api/members", async ({ user, body }) => {
        const data = memberData(obj(body));
        return db.$transaction(async (tx) => {
          const m = await tx.member.create({ data });
          await audit(tx, user!.id, "MEMBER_CREATED", m.id, data);
          return m;
        });
      })
      .patch("/api/members/:id", async ({ user, body, params }) =>
        db.$transaction(async (tx) => {
          await lock(tx, params.id);
          const m = await tx.member.findUnique({ where: { id: params.id } });
          if (!m || m.deletedAt) fail("فرد پیدا نشد", 404);
          const data = memberData(obj(body));
          const changed = await tx.member.update({
            where: { id: params.id },
            data,
          });
          await audit(
            tx,
            user!.id,
            "MEMBER_UPDATED",
            params.id,
            {},
            {
              entityType: "MEMBER",
              reason: text(obj(body).reason, 1000, true),
              before: m,
              after: changed,
            },
          );
          return changed;
        }),
      )
      .post("/api/loans/preview", async ({ body }) => {
        const settings = await db.settings.findUniqueOrThrow({
          where: { id: 1 },
        });
        return schedule(parseTerms(obj(body), settings));
      })
      .post("/api/loans", ({ user, body }) => createLoan(user!, obj(body)))
      .get("/api/loans/:id", async ({ params }) =>
        viewLoan(await getLoan(params.id)),
      )
      .post("/api/payments/quote", async ({ body }) => {
        const b = obj(body),
          loan = await getLoan(text(b.loanId, 100, true));
        return paymentQuote(
          loan,
          b,
          await db.settings.findUniqueOrThrow({ where: { id: 1 } }),
        );
      })
      .post("/api/payments", ({ user, body }) =>
        createPayment(user!, obj(body)),
      )
      .post("/api/requests", async ({ user, body }) => {
        const b = obj(body),
          targetId = text(b.targetId, 100, true),
          kind = text(b.kind, 30, true),
          reason = text(b.reason, 1000, true);
        return db.$transaction(async (tx) => {
          await lock(tx, kind + targetId);
          if (
            await tx.approval.findFirst({
              where: { kind, targetId, status: "PENDING" },
            })
          )
            fail("برای این مورد درخواست در انتظار بررسی وجود دارد", 409);
          let label = "";
          if (kind === "DELETE_MEMBER") {
            const m = await tx.member.findUnique({ where: { id: targetId } });
            if (!m || m.deletedAt) fail("فرد پیدا نشد", 404);
            label = m!.fullName;
          } else if (kind === "DELETE_LOAN") {
            const l = await getLoan(targetId, tx);
            label = `وام ${l.number} — ${l.member.fullName}`;
          } else if (kind === "VOID_PAYMENT") {
            const p = await tx.payment.findUnique({
              where: { id: targetId },
              include: { loan: { include: { member: true } } },
            });
            if (!p || p.voidedAt) fail("دریافت پیدا نشد", 404);
            label = `رسید ${p!.receipt} — ${p!.loan.member.fullName}`;
          } else fail("نوع درخواست معتبر نیست");
          const r = await tx.approval.create({
            data: {
              kind,
              targetId,
              targetLabel: label,
              reason,
              requesterId: user!.id,
            },
          });
          await audit(tx, user!.id, "REQUEST_CREATED", targetId, {
            kind,
            reason,
          });
          return r;
        });
      })
      .post("/api/requests/:id/review", ({ user, params, body }) =>
        reviewRequest(user!, params.id, obj(body)),
      )
      .put("/api/settings", async ({ user, body }) => {
        admin(user!);
        const b = obj(body);
        if (
          !["ANNUITY", "FLAT", "ZERO"].includes(b.interestMethod) ||
          !["SIMPLE", "COMPOUND"].includes(b.penaltyMode)
        )
          fail("روش محاسبه معتبر نیست");
        if (
          typeof b.penaltyFirst !== "boolean" ||
          typeof b.allowPenaltyOverride !== "boolean"
        )
          fail("تنظیمات معتبر نیست");
        const data = {
          organization: text(b.organization, 100, true),
          annualRate: num(b.annualRate, 0, 100),
          interestMethod: b.interestMethod,
          penaltyRate: num(b.penaltyRate, 0, 100),
          penaltyMode: b.penaltyMode,
          graceDays: num(b.graceDays, 0, 365, true),
          defaultCount: num(b.defaultCount, 1, 360, true),
          overdueDays: num(b.overdueDays, 1, 3650, true),
          doubtfulDays: num(b.doubtfulDays, 2, 36500, true),
          penaltyFirst: b.penaltyFirst,
          allowPenaltyOverride: b.allowPenaltyOverride,
          receiptNote: text(b.receiptNote, 1000),
          ...operationalSettings(
            b,
            await db.settings.findUniqueOrThrow({ where: { id: 1 } }),
          ),
        };
        if (data.doubtfulDays <= data.overdueDays)
          fail("مرز مشکوک‌الوصول باید بیشتر از مرز معوق باشد");
        return db.$transaction(async (tx) => {
          const previous = await tx.settings.findUniqueOrThrow({
            where: { id: 1 },
          });
          const s = await tx.settings.update({ where: { id: 1 }, data });
          await audit(tx, user!.id, "SETTINGS_UPDATED", "1", {
            previous,
            data,
          });
          return s;
        });
      })
      .post("/api/users", async ({ user, body }) => {
        admin(user!);
        const b = obj(body),
          password = text(b.password, 200, true);
        if (password.length < 10) fail("رمز باید حداقل ۱۰ نویسه باشد");
        if (!["ADMIN", "OPERATOR"].includes(b.role)) fail("نقش معتبر نیست");
        return db.$transaction(async (tx) => {
          const u = await tx.user.create({
            data: {
              name: text(b.name, 100, true),
              username: text(b.username, 80, true),
              passwordHash: await Bun.password.hash(password),
              role: b.role,
            },
          });
          await audit(
            tx,
            user!.id,
            "USER_CREATED",
            u.id,
            {},
            { entityType: "USER", after: publicUser(u) },
          );
          return publicUser(u);
        });
      })
      .patch("/api/users/:id", async ({ user, params, body }) => {
        admin(user!);
        const b = obj(body);
        if (typeof b.active !== "boolean") fail("وضعیت معتبر نیست");
        if (params.id === user!.id)
          fail("نمی‌توانید حساب خودتان را غیرفعال کنید");
        return db.$transaction(async (tx) => {
          const u = await tx.user.update({
            where: { id: params.id },
            data: { active: b.active },
          });
          await tx.session.deleteMany({ where: { userId: params.id } });
          await audit(tx, user!.id, "USER_STATUS_CHANGED", params.id, {
            active: b.active,
          });
          return publicUser(u);
        });
      })
      .get("/api/services", () => ({
        storage: storageStatus(),
        sms: smsStatus(),
      }))
      .get("/api/documents", async ({ query }) => {
        const q = query as Record<string, string>,
          where: any = {};
        if (q.loanId) where.loanId = q.loanId;
        if (q.entityId) {
          where.entityId = q.entityId;
          if (q.entityType) where.entityType = q.entityType;
        }
        if (q.memberId) where.memberId = q.memberId;
        if (q.before) where.number = { lt: num(q.before, 1, 2147483647, true) };
        return db.document.findMany({
          where,
          orderBy: { number: "desc" },
          take: 200,
        });
      })
      .get("/api/documents/:id", ({ params }) =>
        db.document.findUniqueOrThrow({ where: { id: params.id } }),
      )
      .post("/api/loans/:id/amend-preview", async ({ user, params, body }) => {
        admin(user!);
        return amendmentPreview(
          await getLoan(params.id),
          obj(body),
          await db.settings.findUniqueOrThrow({ where: { id: 1 } }),
        );
      })
      .post("/api/loans/:id/amend", ({ user, params, body }) =>
        amendLoan(user!, params.id, obj(body)),
      )
      .post("/api/loans/:id/reschedule", ({ user, params, body }) =>
        rescheduleLoan(user!, params.id, obj(body)),
      )
      .patch("/api/loans/:id/notes", async ({ user, params, body }) =>
        db.$transaction(async (tx) => {
          await lock(tx, params.id);
          const l = await getLoan(params.id, tx),
            b = obj(body),
            notes = text(b.notes, 1000),
            reason = text(b.reason, 1000, true);
          await tx.loan.update({ where: { id: l.id }, data: { notes } });
          await audit(
            tx,
            user!.id,
            "LOAN_NOTES_CORRECTED",
            l.id,
            {},
            {
              entityType: "LOAN",
              loanId: l.id,
              reason,
              before: { notes: l.notes },
              after: { notes },
            },
          );
          return { ok: true };
        }),
      )
      .post("/api/loans/:id/waiver-quote", async ({ params, body }) =>
        waiverQuote(
          await getLoan(params.id),
          obj(body),
          await db.settings.findUniqueOrThrow({ where: { id: 1 } }),
        ),
      )
      .post("/api/loans/:id/waivers", ({ user, params, body }) =>
        requestFinancial(user!, params.id, obj(body), "WAIVE_PENALTY"),
      )
      .post("/api/loans/:id/settlement-quote", async ({ params, body }) =>
        settlementQuote(
          await getLoan(params.id),
          obj(body),
          await db.settings.findUniqueOrThrow({ where: { id: 1 } }),
        ),
      )
      .post("/api/loans/:id/settlements", ({ user, params, body }) =>
        requestFinancial(user!, params.id, obj(body), "SETTLE_LOAN"),
      )
      .post("/api/adjustments/:id/reverse", ({ user, params, body }) =>
        reverseAdjustment(user!, params.id, obj(body)),
      )
      .post("/api/settlements/:id/reverse", ({ user, params, body }) =>
        reverseZeroSettlement(user!, params.id, obj(body)),
      )
      .post("/api/loans/:id/follow-ups", ({ user, params, body }) =>
        recordFollowUp(user!, params.id, obj(body)),
      )
      .get("/api/attachments", async ({ query }) => {
        const q = query as Record<string, string>;
        await attachmentTarget(
          text(q.entityType, 20, true),
          text(q.entityId, 100, true),
        );
        return db.attachment.findMany({
          where: { entityType: q.entityType, entityId: q.entityId },
          orderBy: { createdAt: "desc" },
        });
      })
      .post(
        "/api/attachments",
        async ({ user, request }) =>
          uploadAttachment(user!, await request.formData()),
        { parse: "none" },
      )
      .get("/api/attachments/:id/download", ({ params }) =>
        downloadAttachment(params.id),
      )
      .post("/api/attachments/:id/archive", ({ user, params, body }) =>
        archiveAttachment(user!, params.id, obj(body)),
      )
      .patch("/api/payments/:id/metadata", async ({ user, params, body }) =>
        db.$transaction(async (tx) => {
          const b = obj(body),
            p = await tx.payment.findUniqueOrThrow({
              where: { id: params.id },
            });
          await lock(tx, p.loanId);
          const { paymentMetadata } = await import("./service");
          const changed = await tx.payment.update({
            where: { id: p.id },
            data: paymentMetadata(b),
          });
          await audit(
            tx,
            user!.id,
            "PAYMENT_METADATA_CORRECTED",
            p.id,
            {},
            {
              entityType: "PAYMENT",
              loanId: p.loanId,
              reason: text(b.reason, 1000, true),
              before: p,
              after: changed,
            },
          );
          return changed;
        }),
      )
      .get("/api/sms", ({ query }) =>
        db.smsMessage.findMany({
          where: query.loanId ? { loanId: query.loanId } : {},
          orderBy: { createdAt: "desc" },
          take: 200,
          include: { deliveries: { orderBy: { createdAt: "asc" } } },
        }),
      )
      .post("/api/sms/status", () => syncSmsDelivery())
      .post("/api/loans/:id/messages", ({ user, params, body }) =>
        queueDirectSms(user!, params.id, obj(body)),
      )
      .post("/api/sms/plan", async ({ user }) => {
        admin(user!);
        return planReminders();
      })
      .post("/api/loans/:id/reminders", ({ user, params, body }) =>
        queueManualReminder(user!, params.id, obj(body)),
      )
      .post("/api/sms/:id/action", ({ user, params, body }) =>
        changeSms(user!, params.id, obj(body)),
      )
      .get("/api/imports/fields", () => importFields)
      .get(
        "/api/imports/template/:kind",
        async ({ params }) =>
          new Response((await template(params.kind)) as any, {
            headers: {
              "Content-Type":
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              "Content-Disposition": `attachment; filename="${params.kind.toLowerCase()}-template.xlsx"`,
            },
          }),
      )
      .post(
        "/api/imports",
        async ({ user, request }) =>
          uploadImport(user!, await request.formData()),
        { parse: "none" },
      )
      .get("/api/imports", async ({ user }) => {
        admin(user!);
        return (
          await db.importBatch.findMany({
            orderBy: { createdAt: "desc" },
            take: 100,
          })
        ).map(safeBatch);
      })
      .get("/api/imports/:id", async ({ user, params }) => {
        admin(user!);
        return safeBatch(
          await db.importBatch.findUniqueOrThrow({ where: { id: params.id } }),
        );
      })
      .get("/api/imports/:id/source", async ({ user, params }) => {
        admin(user!);
        const b = await db.importBatch.findUniqueOrThrow({
          where: { id: params.id },
        });
        return new Response(b.sourceBytes as any, {
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(b.filename)}`,
          },
        });
      })
      .post("/api/imports/:id/preview", ({ user, params, body }) =>
        previewImport(user!, params.id, obj(body)),
      )
      .post("/api/imports/:id/commit", ({ user, params }) =>
        commitImport(user!, params.id),
      )
      .get("/api/archive", async ({ user }) => {
        admin(user!);
        return {
          members: await db.member.findMany({
            where: { deletedAt: { not: null } },
          }),
          loans: await db.loan.findMany({
            where: { deletedAt: { not: null } },
            include: { member: true },
          }),
        };
      })
      .post(
        "/api/archive/:type/:id/restore",
        async ({ user, params, body }) => {
          admin(user!);
          return db.$transaction(async (tx) => {
            await lock(tx, params.id);
            const reason = text(obj(body).reason, 1000, true);
            if (params.type === "members") {
              const m = await tx.member.findUniqueOrThrow({
                where: { id: params.id },
              });
              await tx.member.update({
                where: { id: m.id },
                data: { deletedAt: null },
              });
              await audit(
                tx,
                user!.id,
                "MEMBER_RESTORED",
                m.id,
                {},
                {
                  entityType: "MEMBER",
                  reason,
                  before: m,
                  after: { ...m, deletedAt: null },
                },
              );
            } else if (params.type === "loans") {
              const l = await tx.loan.findUniqueOrThrow({
                where: { id: params.id },
                include: { member: true },
              });
              if (l.member.deletedAt) fail("ابتدا پرونده فرد را بازیابی کنید");
              await tx.loan.update({
                where: { id: l.id },
                data: { deletedAt: null },
              });
              await audit(
                tx,
                user!.id,
                "LOAN_RESTORED",
                l.id,
                {},
                {
                  entityType: "LOAN",
                  loanId: l.id,
                  reason,
                  before: l,
                  after: { ...l, deletedAt: null },
                },
              );
            } else fail("نوع پرونده معتبر نیست");
            return { ok: true };
          });
        },
      )
      .get("/api/audit", async ({ user }) => {
        admin(user!);
        return db.audit.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
      })
      .get("/api/backup", async ({ user }) => {
        admin(user!);
        const [
          settings,
          members,
          loans,
          payments,
          allocations,
          requests,
          auditLog,
        ] = await Promise.all([
          db.settings.findMany(),
          db.member.findMany(),
          db.loan.findMany({ include: { installments: true } }),
          db.payment.findMany(),
          db.allocation.findMany(),
          db.approval.findMany(),
          db.audit.findMany(),
        ]);
        return {
          version: 1,
          exportedAt: new Date(),
          settings,
          members,
          loans,
          payments,
          allocations,
          requests,
          audit: auditLog,
          documents: await db.document.findMany(),
          adjustments: await db.financialAdjustment.findMany(),
          settlements: await db.settlement.findMany(),
          revisions: await db.loanRevision.findMany(),
          dueChanges: await db.dueDateChange.findMany(),
          attachments: await db.attachment.findMany(),
          followUps: await db.followUp.findMany(),
          sms: await db.smsMessage.findMany({ include: { deliveries: true } }),
          imports: (await db.importBatch.findMany()).map(safeBatch),
        };
      }),
  );
if (import.meta.main) {
  app.listen({
    port: Number(process.env.PORT ?? 4100),
    hostname: process.env.HOST ?? "127.0.0.1",
  });
  console.log(`API ready at ${app.server?.url}`);
}
export { app };
