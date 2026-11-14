import { S3Client } from "bun";
import { createHash, randomUUID } from "node:crypto";
import type { User } from "./generated/prisma/client";
import { db } from "./db";
import { admin, audit, fail, text } from "./service";
export function storageStatus() {
  const configured =
    !!process.env.S3_BUCKET &&
    !!process.env.S3_ACCESS_KEY_ID &&
    !!process.env.S3_SECRET_ACCESS_KEY;
  return {
    configured,
    provider: "S3-compatible",
    maxBytes:
      Math.min(20, Math.max(1, Number(process.env.S3_MAX_UPLOAD_MB) || 10)) *
      1024 *
      1024,
  };
}
function store() {
  if (!storageStatus().configured)
    fail("ذخیره‌ساز مدارک هنوز در env پیکربندی نشده است", 503);
  return new S3Client({
    bucket: process.env.S3_BUCKET!,
    accessKeyId: process.env.S3_ACCESS_KEY_ID!,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    region: process.env.S3_REGION ?? "us-east-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    virtualHostedStyle: process.env.S3_FORCE_PATH_STYLE !== "true",
  });
}
export async function attachmentTarget(entityType: string, entityId: string) {
  if (entityType === "MEMBER") {
    const m = await db.member.findUnique({ where: { id: entityId } });
    if (!m) fail("پرونده پیدا نشد", 404);
    return { memberId: entityId, loanId: undefined };
  }
  if (entityType === "LOAN") {
    const l = await db.loan.findUnique({ where: { id: entityId } });
    if (!l) fail("وام پیدا نشد", 404);
    return { memberId: l!.memberId, loanId: entityId };
  }
  if (entityType === "PAYMENT") {
    const p = await db.payment.findUnique({
      where: { id: entityId },
      include: { loan: true },
    });
    if (!p) fail("رسید پیدا نشد", 404);
    return { loanId: p!.loanId, memberId: p!.loan.memberId };
  }
  fail("نوع پرونده پیوست معتبر نیست");
}
export async function uploadAttachment(u: User, form: FormData) {
  const s3 = store(),
    file = form.get("file");
  if (!(file instanceof File)) fail("فایل انتخاب کنید");
  if (file.size < 1 || file.size > storageStatus().maxBytes)
    fail("حجم فایل از سقف مجاز بیشتر است");
  const entityType = text(form.get("entityType"), 20, true),
    entityId = text(form.get("entityId"), 100, true),
    target = await attachmentTarget(entityType, entityId),
    bytes = new Uint8Array(await file.arrayBuffer());
  const head = Buffer.from(bytes.subarray(0, 16)),
    ext = file.name.split(".").at(-1)?.toLowerCase();
  const types: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
  if (!ext || !types[ext]) fail("فقط PDF، تصویر، Word و Excel مجاز هستند");
  const valid =
    ext === "pdf"
      ? head.toString().startsWith("%PDF-")
      : ext === "png"
        ? head
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : ["jpg", "jpeg"].includes(ext)
          ? head[0] === 255 && head[1] === 216
          : ext === "webp"
            ? head.toString("ascii", 0, 4) === "RIFF" &&
              head.toString("ascii", 8, 12) === "WEBP"
            : head[0] === 80 && head[1] === 75;
  if (!valid) fail("محتوای فایل با پسوند آن سازگار نیست");
  const sha256 = createHash("sha256").update(bytes).digest("hex"),
    id = randomUUID(),
    filename = file.name.replace(/[\r\n\x00-\x1f/\\]/g, "_").slice(0, 180),
    key = `${process.env.S3_PREFIX ?? "installments"}/${entityType.toLowerCase()}/${entityId}/${id}.${ext}`;
  const a = await db.attachment.create({
    data: {
      id,
      entityType,
      entityId,
      ...target,
      filename,
      contentType: types[ext],
      size: file.size,
      sha256,
      objectKey: key,
      bucket: process.env.S3_BUCKET!,
      actorId: u.id,
      actorName: u.name,
      description: text(form.get("description"), 1000),
    },
  });
  try {
    await s3.write(key, bytes, { type: types[ext] });
    const stat = await s3.stat(key);
    if (stat.size !== bytes.byteLength)
      throw new Error("اندازه فایل ذخیره‌شده متفاوت است");
    return db.$transaction(async (tx) => {
      const ready = await tx.attachment.update({
        where: { id },
        data: { status: "READY" },
      });
      await audit(
        tx,
        u.id,
        "ATTACHMENT_UPLOADED",
        id,
        { filename, size: file.size, sha256 },
        { entityType: "ATTACHMENT", ...target, after: ready },
      );
      return ready;
    });
  } catch (e) {
    await db.$transaction(async (tx) => {
      await tx.attachment.update({
        where: { id },
        data: { status: "FAILED", failure: "ارسال به ذخیره‌ساز ناموفق بود" },
      });
      await audit(
        tx,
        u.id,
        "ATTACHMENT_FAILED",
        id,
        { filename },
        {
          entityType: "ATTACHMENT",
          ...target,
          reason: "ارسال به ذخیره‌ساز ناموفق بود",
        },
      );
    });
    fail("ارسال به ذخیره‌ساز ناموفق بود؛ تنظیمات S3 را بررسی کنید", 502);
  }
}
export async function downloadAttachment(id: string) {
  const a = await db.attachment.findUniqueOrThrow({ where: { id } });
  if (a.status !== "READY") fail("فایل آماده دریافت نیست");
  try {
    const file = store().file(a.objectKey, { bucket: a.bucket });
    return new Response(file.stream(), {
      headers: {
        "Content-Type": a.contentType,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.filename)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    fail("ارتباط با ذخیره‌ساز برقرار نشد", 502);
  }
}
export async function archiveAttachment(u: User, id: string, b: any) {
  admin(u);
  return db.$transaction(async (tx) => {
    const a = await tx.attachment.findUniqueOrThrow({ where: { id } });
    if (a.archivedAt) fail("مدرک قبلاً بایگانی شده است");
    const reason = text(b.reason, 1000, true);
    const changed = await tx.attachment.update({
      where: { id },
      data: { archivedAt: new Date() },
    });
    await audit(
      tx,
      u.id,
      "ATTACHMENT_ARCHIVED",
      id,
      {},
      {
        entityType: "ATTACHMENT",
        loanId: a.loanId ?? undefined,
        memberId: a.memberId ?? undefined,
        reason,
        before: a,
        after: changed,
      },
    );
    return changed;
  });
}
