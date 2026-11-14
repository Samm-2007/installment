import ExcelJS from "exceljs";
import { parse } from "csv-parse/sync";
import { createHash } from "node:crypto";
import { Decimal, digits, fromJalali, iso, today } from "@mehran/domain";
import type { Prisma, User, ImportBatch } from "./generated/prisma/client";
import { db } from "./db";
import {
  admin,
  asDate,
  audit,
  createLoanTx,
  createPaymentTx,
  date,
  fail,
  getLoan,
  lock,
  memberData,
  num,
  text,
} from "./service";
import { amendLoanTx } from "./operations";
type Field = { key: string; label: string; required?: boolean };
export const importFields: Record<string, Field[]> = {
  MEMBERS: [
    { key: "fullName", label: "نام و نام خانوادگی", required: true },
    { key: "phone", label: "شماره همراه", required: true },
    { key: "nationalId", label: "کد ملی" },
    { key: "externalId", label: "شناسه قبلی فرد" },
    { key: "address", label: "نشانی" },
    { key: "guarantor", label: "ضامن" },
    { key: "notes", label: "یادداشت" },
  ],
  LOANS: [
    { key: "externalId", label: "شماره قبلی وام", required: true },
    { key: "memberKey", label: "کد ملی یا همراه فرد", required: true },
    { key: "principal", label: "مبلغ وام ریال", required: true },
    { key: "count", label: "تعداد اقساط", required: true },
    { key: "issuedOn", label: "تاریخ صدور" },
    { key: "firstDue", label: "اولین سررسید", required: true },
    { key: "annualRate", label: "سود سالانه درصد" },
    { key: "interestMethod", label: "روش سود" },
    { key: "penaltyRate", label: "دیرکرد ماهانه درصد" },
    { key: "penaltyMode", label: "روش دیرکرد" },
    { key: "graceDays", label: "مهلت روز" },
    { key: "notes", label: "توضیحات" },
  ],
  INSTALLMENTS: [
    { key: "loanKey", label: "شماره قبلی یا فعلی وام", required: true },
    { key: "index", label: "ردیف قسط", required: true },
    { key: "dueDate", label: "سررسید", required: true },
    { key: "amount", label: "مبلغ قسط ریال", required: true },
    { key: "principal", label: "سهم اصل ریال" },
    { key: "interest", label: "سهم سود ریال" },
  ],
  PAYMENTS: [
    { key: "externalId", label: "شناسه قبلی دریافت", required: true },
    { key: "loanKey", label: "شماره قبلی یا فعلی وام", required: true },
    { key: "indexes", label: "شماره اقساط", required: true },
    { key: "paidOn", label: "تاریخ پرداخت", required: true },
    { key: "amount", label: "مبلغ دریافت ریال", required: true },
    { key: "method", label: "نوع دریافت" },
    { key: "reference", label: "شماره پیگیری" },
    { key: "note", label: "توضیحات" },
  ],
};
const normalized = (s: string) =>
  digits(s).replace(/ي/g, "ی").replace(/ك/g, "ک").trim();
const numeric = (s: any) =>
  normalized(String(s ?? "")).replace(/[,٬\s٪%]/g, "");
const amount = (s: any) => String(num(numeric(s), 0, 900000000000000, true));
const parseDate = (s: any) => {
  const v = normalized(String(s ?? "")).replace(/-/g, "/"),
    parts = v.split("/").map(Number);
  if (parts[0] < 1700) return fromJalali(v);
  return date(
    `${parts[0]}-${String(parts[1]).padStart(2, "0")}-${String(parts[2]).padStart(2, "0")}`,
  );
};
const json = (v: any) => JSON.parse(JSON.stringify(v));
export async function template(kind: string) {
  if (!importFields[kind]) fail("نوع ورود معتبر نیست");
  const wb = new ExcelJS.Workbook(),
    sheet = wb.addWorksheet("اطلاعات");
  sheet.views = [{ rightToLeft: true }];
  sheet.addRow(importFields[kind].map((f) => f.label));
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((c) => (c.width = 25));
  const help = wb.addWorksheet("راهنما");
  help.views = [{ rightToLeft: true }];
  help.getColumn(1).width = 110;
  for (const line of [
    "همه مبالغ ریال هستند؛ تاریخ‌ها می‌توانند شمسی ۱۴۰۵/۰۸/۲۵ یا میلادی 2026-11-16 باشند.",
    "روش سود: ANNUITY (مانده کاهشی)، FLAT (ثابت)، ZERO (بدون سود).",
    "روش دیرکرد: SIMPLE یا COMPOUND. نوع دریافت: CASH، CARD_TRANSFER، BANK_TRANSFER، POS، OTHER.",
    "شماره اقساط دریافت را با ویرگول جدا کنید؛ مانند 1,2.",
    "برای ورود جدول اختصاصی، تمام اقساط یک وام را یکجا وارد کنید. اصل و سود اختیاری‌اند؛ در صورت نبودن بر اساس نسبت مبالغ محاسبه می‌شوند.",
    "به‌روزرسانی اطلاعات موجود فقط با انتخاب صریح حالت به‌روزرسانی و ثبت علت انجام می‌شود.",
  ])
    help.addRow([line]);
  return wb.xlsx.writeBuffer();
}
export async function uploadImport(u: User, form: FormData) {
  admin(u);
  const file = form.get("file"),
    kind = text(form.get("kind"), 30, true);
  if (!importFields[kind]) fail("نوع ورود معتبر نیست");
  if (!(file instanceof File) || file.size < 1 || file.size > 5 * 1024 * 1024)
    fail("فایل Excel یا CSV حداکثر ۵ مگابایت انتخاب کنید");
  const bytes = Buffer.from(await file.arrayBuffer()),
    checksum = createHash("sha256").update(bytes).digest("hex");
  const existing = await db.importBatch.findUnique({
    where: { kind_checksum: { kind, checksum } },
  });
  if (existing) return safeBatch(existing);
  let raw: unknown[][] = [];
  try {
    if (/\.xlsx$/i.test(file.name)) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(bytes as any);
      const sheet = wb.worksheets[0];
      if (!sheet || sheet.rowCount > 1001) fail("حداکثر ۱۰۰۰ ردیف مجاز است");
      sheet.eachRow((row) =>
        raw.push(
          (row.values as any[])
            .slice(1)
            .map((v) =>
              v instanceof Date
                ? iso(v)
                : v && typeof v === "object"
                  ? "text" in v
                    ? v.text
                    : "result" in v
                      ? v.result
                      : "richText" in v
                        ? v.richText.map((x: any) => x.text).join("")
                        : ""
                  : v,
            ),
        ),
      );
    } else if (/\.csv$/i.test(file.name)) {
      raw = parse(bytes.toString("utf8"), {
        bom: true,
        skip_empty_lines: true,
        relax_column_count: true,
        trim: true,
      });
    } else fail("پسوند فایل باید xlsx یا csv باشد");
  } catch (e) {
    if (e instanceof Error && "status" in e) throw e;
    fail("فایل قابل خواندن نیست؛ از فایل نمونه استفاده کنید");
  }
  if (raw.length < 2 || raw.length > 1001)
    fail("فایل باید سرستون و ۱ تا ۱۰۰۰ ردیف اطلاعات داشته باشد");
  const headers = raw[0].map((v) => String(v ?? "").trim());
  if (
    headers.length > 40 ||
    headers.some((h) => !h || h === "_row") ||
    new Set(headers).size !== headers.length
  )
    fail("سرستون خالی یا تکراری مجاز نیست");
  const rows = raw
    .slice(1)
    .map((r, index) =>
      Object.fromEntries([
        ["_row", index + 2],
        ...headers.map((h, i) => [h, String(r[i] ?? "").trim()]),
      ]),
    )
    .filter((r) => headers.some((h) => r[h] !== ""));
  if (!rows.length) fail("ردیف اطلاعاتی پیدا نشد");
  const mapping = Object.fromEntries(
    importFields[kind].map((f) => [
      f.key,
      headers.find(
        (h) => normalized(h) === normalized(f.label) || h === f.key,
      ) ?? "",
    ]),
  );
  const batch = await db.$transaction(async (tx) => {
    const b = await tx.importBatch.create({
      data: {
        kind,
        filename: file.name.slice(0, 180),
        checksum,
        sourceBytes: bytes,
        rows: json(rows),
        mapping,
        actorId: u.id,
        actorName: u.name,
      },
    });
    await audit(
      tx,
      u.id,
      "IMPORT_UPLOADED",
      b.id,
      { kind, rowCount: rows.length, checksum, filename: b.filename },
      { entityType: "IMPORT" },
    );
    return b;
  });
  return safeBatch(batch);
}
export function safeBatch(b: ImportBatch) {
  const { sourceBytes, rows, ...rest } = b;
  return {
    ...rest,
    columns: Object.keys((rows as any[])[0] ?? {}).filter((k) => k !== "_row"),
    rowCount: (rows as any[]).length,
    sample: (rows as any[]).slice(0, 5),
    fields: importFields[b.kind],
  };
}
async function memberByKey(tx: Prisma.TransactionClient, key: string) {
  const matches = await tx.member.findMany({
    where: {
      deletedAt: null,
      OR: [{ nationalId: key }, { phone: key }, { externalId: key }],
    },
  });
  if (matches.length !== 1)
    fail(
      matches.length
        ? "شناسه فرد مبهم است؛ از کد ملی استفاده کنید"
        : "فرد پیدا نشد؛ ابتدا افراد را وارد کنید",
    );
  return matches[0];
}
async function loanByKey(tx: Prisma.TransactionClient, key: string) {
  let l = await tx.loan.findUnique({ where: { externalId: key } });
  if (!l && /^\d+$/.test(key))
    l = await tx.loan.findUnique({ where: { number: Number(key) } });
  if (!l || l.deletedAt) fail("وام پیدا نشد؛ ابتدا وام‌ها را وارد کنید");
  return getLoan(l!.id, tx);
}
function mapped(batch: ImportBatch, r: any) {
  const mapping = batch.mapping as Record<string, string>;
  return Object.fromEntries(
    importFields[batch.kind]
      .filter((f) => mapping[f.key])
      .map((f) => [f.key, r[mapping[f.key]] ?? ""]),
  );
}
async function applyRow(
  tx: Prisma.TransactionClient,
  u: User,
  batch: ImportBatch,
  r: any,
) {
  const b = mapped(batch, r);
  const update = batch.mode === "UPDATE";
  if (batch.kind === "MEMBERS") {
    const data = memberData({
      ...b,
      phone: numeric(b.phone),
      nationalId: numeric(b.nationalId),
    });
    const found = await tx.member.findMany({
      where: {
        OR: [
          ...(data.nationalId ? [{ nationalId: data.nationalId }] : []),
          ...(data.externalId ? [{ externalId: data.externalId }] : []),
          { phone: data.phone },
        ],
      },
    });
    if (found.length > 1) fail("چند فرد با این شناسه یا شماره همراه وجود دارد");
    const existing = found[0];
    if (existing) {
      if (existing.deletedAt)
        fail("پرونده بایگانی شده است؛ ابتدا از بایگانی بازیابی کنید");
      if (!update)
        return { action: "SKIP", id: existing.id, label: data.fullName };
      await lock(tx, existing.id);
      const changed = await tx.member.update({
        where: { id: existing.id },
        data: {
          ...existing,
          ...Object.fromEntries(
            Object.keys(b)
              .filter((k) => k !== "memberKey")
              .map((k) => [k, (data as any)[k]]),
          ),
        },
      });
      await audit(
        tx,
        u.id,
        "MEMBER_UPDATED",
        existing.id,
        { batchId: batch.id },
        {
          entityType: "MEMBER",
          reason: batch.reason,
          before: existing,
          after: changed,
        },
      );
      return { action: "UPDATE", id: changed.id, label: changed.fullName };
    }
    const m = await tx.member.create({ data });
    await audit(
      tx,
      u.id,
      "MEMBER_CREATED",
      m.id,
      { batchId: batch.id },
      { entityType: "MEMBER", after: m, reason: "ورود اطلاعات از فایل" },
    );
    return { action: "CREATE", id: m.id, label: m.fullName };
  }
  if (batch.kind === "LOANS") {
    const externalId = text(b.externalId, 100, true),
      member = await memberByKey(tx, normalized(b.memberKey));
    const existing = await tx.loan.findUnique({ where: { externalId } });
    if (existing && !update)
      return { action: "SKIP", id: existing.id, label: externalId };
    const input = {
      ...b,
      externalId,
      memberId: member.id,
      principal: amount(b.principal),
      count: Number(numeric(b.count)),
      firstDue: parseDate(b.firstDue),
      ...(b.issuedOn ? { issuedOn: parseDate(b.issuedOn) } : {}),
      ...(b.annualRate ? { annualRate: numeric(b.annualRate) } : {}),
      ...(b.penaltyRate ? { penaltyRate: numeric(b.penaltyRate) } : {}),
      ...(b.graceDays ? { graceDays: Number(numeric(b.graceDays)) } : {}),
    };
    for (const k of [
      "interestMethod",
      "penaltyMode",
      "annualRate",
      "penaltyRate",
      "graceDays",
    ])
      if ((input as any)[k] === "") delete (input as any)[k];
    if (existing) {
      await lock(tx, existing.id);
      const l = await getLoan(existing.id, tx);
      if (l.memberId !== member.id)
        fail("مالک وام موجود با فرد فایل یکسان نیست");
      const s = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
      await amendLoanTx(
        tx,
        u,
        l,
        {
          ...l,
          issuedOn: l.issuedOn ? iso(l.issuedOn) : undefined,
          annualRate: String(l.annualRate),
          penaltyRate: String(l.penaltyRate),
          ...input,
          reason: batch.reason,
        },
        s,
      );
      return { action: "UPDATE", id: l.id, label: externalId };
    }
    const l = await createLoanTx(tx, u, input);
    return { action: "CREATE", id: l.id, label: externalId };
  }
  if (batch.kind === "PAYMENTS") {
    const externalId = text(b.externalId, 100, true),
      existing = await tx.payment.findUnique({ where: { externalId } });
    if (existing) return { action: "SKIP", id: existing.id, label: externalId };
    const l = await loanByKey(tx, normalized(b.loanKey)),
      indexes = normalized(String(b.indexes))
        .split(/[,،;؛\s]+/)
        .filter(Boolean)
        .map(Number),
      ids = l.installments
        .filter((i) => i.revision === l.revision && indexes.includes(i.index))
        .map((i) => i.id);
    if (ids.length !== indexes.length)
      fail("شماره اقساط نامعتبر یا تکراری است");
    const methods: Record<string, string> = {
      نقدی: "CASH",
      کارت‌به‌کارت: "CARD_TRANSFER",
      "کارت به کارت": "CARD_TRANSFER",
      "انتقال بانکی": "BANK_TRANSFER",
      کارتخوان: "POS",
      سایر: "OTHER",
    };
    const p = await createPaymentTx(tx, u, {
      loanId: l.id,
      installmentIds: ids,
      paidOn: parseDate(b.paidOn),
      amount: amount(b.amount),
      method: methods[b.method] ?? (b.method || "BANK_TRANSFER"),
      reference: b.reference,
      note: b.note,
      externalId,
      idempotencyKey: "import:" + batch.id + ":" + r._row,
      suppressSms: true,
    });
    return { action: "CREATE", id: p.id, label: externalId };
  }
  fail("نوع ورود معتبر نیست");
}
type RowResult = {
  row: number;
  action: string;
  label?: string;
  error?: string;
  id?: string;
};
async function applySchedule(
  tx: Prisma.TransactionClient,
  u: User,
  batch: ImportBatch,
  group: any[],
) {
  const b: any[] = group
    .map((r) => ({
      principal: "",
      interest: "",
      ...mapped(batch, r),
      _row: r._row,
    }))
    .sort(
      (a: any, b: any) => Number(numeric(a.index)) - Number(numeric(b.index)),
    );
  const l = await loanByKey(tx, normalized(b[0].loanKey));
  await lock(tx, l.id);
  if (b.length > 360) fail("بیش از ۳۶۰ قسط مجاز نیست");
  const gross = b.reduce((s, r) => s.plus(amount(r.amount)), new Decimal(0));
  if (gross.lt(String(l.principal))) fail("جمع اقساط کمتر از اصل وام است");
  let principalTotal = new Decimal(0);
  const rows = b.map((r, n) => {
    if (Number(numeric(r.index)) !== n + 1)
      fail("شماره اقساط باید از ۱، پیوسته و بدون تکرار باشد");
    const total = new Decimal(amount(r.amount));
    let principal: Decimal;
    if (r.principal !== "") principal = new Decimal(amount(r.principal));
    else if (r.interest !== "") principal = total.minus(amount(r.interest));
    else
      principal =
        n === b.length - 1
          ? new Decimal(String(l.principal)).minus(principalTotal)
          : new Decimal(String(l.principal)).mul(total).div(gross).floor();
    const interest = total.minus(principal);
    if (
      principal.lt(0) ||
      interest.lt(0) ||
      (r.interest !== "" && !interest.eq(amount(r.interest)))
    )
      fail("اصل و سود با مبلغ قسط سازگار نیست");
    principalTotal = principalTotal.plus(principal);
    return {
      index: n + 1,
      dueDate: parseDate(r.dueDate),
      principal: principal.toFixed(0),
      interest: interest.toFixed(0),
      amount: total.toFixed(0),
    };
  });
  if (!principalTotal.eq(String(l.principal)))
    fail("جمع اصل اقساط با مبلغ وام برابر نیست");
  const s = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
  await amendLoanTx(
    tx,
    u,
    l,
    {
      ...l,
      issuedOn: l.issuedOn ? iso(l.issuedOn) : undefined,
      principal: String(l.principal),
      annualRate: String(l.annualRate),
      penaltyRate: String(l.penaltyRate),
      interestMethod:
        l.interestMethod === "CUSTOM" ? "ANNUITY" : l.interestMethod,
      firstDue: rows[0].dueDate,
      count: rows.length,
      customRows: rows,
      reason: batch.reason || "ورود جدول اقساط از فایل",
    },
    s,
  );
  return {
    action: "UPDATE",
    id: l.id,
    label: String(l.externalId ?? l.number),
  };
}
async function execute(
  tx: Prisma.TransactionClient,
  u: User,
  batch: ImportBatch,
) {
  const results: RowResult[] = [],
    rows = batch.rows as any[];
  let groups = rows.map((r) => [r]);
  if (batch.kind === "INSTALLMENTS") {
    const map = new Map<string, any[]>();
    for (const r of rows) {
      const key = normalized(String(mapped(batch, r).loanKey));
      map.set(key, [...(map.get(key) ?? []), r]);
    }
    groups = [...map.values()];
  }
  if (
    batch.kind === "LOANS" &&
    (rows.length > 200 ||
      rows.reduce((s, r) => s + Number(numeric(mapped(batch, r).count)), 0) >
        10000)
  )
    fail("در هر فایل حداکثر ۲۰۰ وام و ۱۰ هزار قسط مجاز است");
  if (batch.kind === "PAYMENTS")
    groups.sort((a, b) => {
      try {
        return parseDate(mapped(batch, a[0]).paidOn).localeCompare(
          parseDate(mapped(batch, b[0]).paidOn),
        );
      } catch {
        return 0;
      }
    });
  for (const [index, group] of groups.entries()) {
    await tx.$executeRawUnsafe(`SAVEPOINT import_row_${index}`);
    try {
      const result =
        batch.kind === "INSTALLMENTS"
          ? await applySchedule(tx, u, batch, group)
          : await applyRow(tx, u, batch, group[0]);
      for (const r of group) results.push({ row: r._row, ...result });
      await tx.$executeRawUnsafe(`RELEASE SAVEPOINT import_row_${index}`);
    } catch (e) {
      await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT import_row_${index}`);
      const error = e as any;
      for (const r of group)
        results.push({
          row: r._row,
          action: "ERROR",
          error: error.status
            ? error.message
            : error.code === "P2002"
              ? "شناسه تکراری است"
              : error.code === "P2034"
                ? "اطلاعات هم‌زمان تغییر کرد؛ پیش‌نمایش را تکرار کنید"
                : "ردیف معتبر نیست؛ تاریخ، شناسه و مبالغ را بررسی کنید",
        });
    }
  }
  results.sort((a, b) => a.row - b.row);
  return {
    rows: results,
    created: results.filter((r) => r.action === "CREATE").length,
    updated: results.filter((r) => r.action === "UPDATE").length,
    skipped: results.filter((r) => r.action === "SKIP").length,
    errors: results.filter((r) => r.action === "ERROR").length,
  };
}
class DryRun extends Error {
  constructor(public result: any) {
    super("preview rollback");
  }
}
export async function previewImport(u: User, id: string, b: any) {
  admin(u);
  const batch = await db.importBatch.findUniqueOrThrow({ where: { id } });
  if (batch.status === "COMMITTED") fail("این فایل قبلاً اعمال شده است");
  const mapping = b.mapping;
  if (!mapping || typeof mapping !== "object") fail("ستون‌ها را مشخص کنید");
  const columns = Object.keys((batch.rows as any[])[0]);
  for (const f of importFields[batch.kind])
    if (
      (f.required && !mapping[f.key]) ||
      (mapping[f.key] && !columns.includes(mapping[f.key]))
    )
      fail("ستون «" + f.label + "» مشخص نشده یا معتبر نیست");
  if (!["SKIP", "UPDATE"].includes(b.mode)) fail("حالت ورود معتبر نیست");
  const reason = text(
    b.reason,
    1000,
    b.mode === "UPDATE" || batch.kind === "INSTALLMENTS",
  );
  const draft = { ...batch, mapping: json(mapping), mode: b.mode, reason };
  let result: any;
  try {
    await db.$transaction(
      async (tx) => {
        const r = await execute(tx, u, draft);
        throw new DryRun(r);
      },
      { timeout: 120000, maxWait: 10000, isolationLevel: "Serializable" },
    );
  } catch (e) {
    if (e instanceof DryRun) result = e.result;
    else throw e;
  }
  return db.$transaction(async (tx) => {
    await lock(tx, "import:" + id);
    const latest = await tx.importBatch.findUniqueOrThrow({ where: { id } });
    if (latest.status === "COMMITTED") fail("فایل قبلاً اعمال شده است");
    const doc = await audit(
      tx,
      u.id,
      "IMPORT_PREVIEWED",
      id,
      {
        summary: {
          created: result.created,
          updated: result.updated,
          errors: result.errors,
          skipped: result.skipped,
        },
      },
      { entityType: "IMPORT", reason },
    );
    const changed = await tx.importBatch.update({
      where: { id },
      data: {
        mapping: json(mapping),
        mode: b.mode,
        reason,
        preview: result,
        status: result.errors ? "INVALID" : "PREVIEWED",
        previewDocumentNumber: doc.number,
      },
    });
    return safeBatch(changed);
  });
}
export async function commitImport(u: User, id: string) {
  admin(u);
  return db.$transaction(
    async (tx) => {
      await lock(tx, "import:" + id);
      const batch = await tx.importBatch.findUniqueOrThrow({ where: { id } });
      if (batch.status === "COMMITTED") return safeBatch(batch);
      if (batch.status !== "PREVIEWED") fail("ابتدا پیش‌نمایش بدون خطا بگیرید");
      const last = await tx.document.aggregate({ _max: { number: true } });
      if (last._max.number !== batch.previewDocumentNumber)
        fail(
          "پس از پیش‌نمایش، اطلاعات تغییر کرده است؛ دوباره پیش‌نمایش بگیرید",
          409,
        );
      const result = await execute(tx, u, batch);
      if (result.errors)
        fail(
          "ورود انجام نشد و هیچ ردیفی اعمال نشد: " +
            result.rows
              .filter((r) => r.error)
              .slice(0, 3)
              .map((r) => `ردیف ${r.row}: ${r.error}`)
              .join("؛ "),
        );
      const changed = await tx.importBatch.update({
        where: { id },
        data: {
          status: "COMMITTED",
          committedAt: new Date(),
          result: json(result),
        },
      });
      await audit(
        tx,
        u.id,
        "IMPORT_COMMITTED",
        id,
        { kind: batch.kind, summary: result, checksum: batch.checksum },
        { entityType: "IMPORT", reason: batch.reason },
      );
      return safeBatch(changed);
    },
    { timeout: 120000, maxWait: 10000, isolationLevel: "Serializable" },
  );
}
