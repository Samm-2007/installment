import { test, expect, type Page } from "@playwright/test";
import { addJalaliMonths, today, toJalali } from "../../packages/domain/src";
import { spawnSync } from "node:child_process";

async function relogin(page: Page) {
  await page.getByLabel("نام کاربری").fill("admin");
  await page
    .getByLabel("رمز عبور")
    .fill(process.env.ADMIN_PASSWORD ?? "Mehran@1405");
  await page.getByRole("button", { name: "ورود به دفترچه اقساط" }).click();
}


let fixtureName = "";
test.afterEach(() => {
  if (!fixtureName) return;
  const result = spawnSync(
    "bun",
    ["run", "scripts/cleanup-ui.ts", fixtureName],
    { stdio: "inherit" },
  );
  if (result.status !== 0) throw new Error("UI fixture archival failed");
});
async function approve(page: Page, reason: string) {
  await page
    .getByRole("navigation")
    .getByRole("button", { name: /کارتابل/ })
    .click();
  await page
    .locator(".request")
    .filter({ hasText: reason })
    .getByRole("button", { name: "تأیید", exact: true })
    .click();
  await page
    .getByRole("button", { name: "تأیید و اعمال", exact: true })
    .click();
  await expect(page.getByRole("status")).toHaveText(/نتیجه بررسی ثبت شد/);
}
test("imports, financial documents, rescheduling and collections", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByLabel("نام کاربری").fill("admin");
  await page
    .getByLabel("رمز عبور")
    .fill(process.env.ADMIN_PASSWORD ?? "Mehran@1405");
  await page.getByRole("button", { name: "ورود به دفترچه اقساط" }).click();
  await expect(
    page.getByRole("heading", { name: "داشبورد مدیریتی", exact: true }),
  ).toBeVisible();
  const stamp = Date.now(),
    externalId = "ui-" + stamp;
  fixtureName = "عضو آزمون رابط " + stamp;
  const memberResponse = await page.request.post("/api/members", {
    data: { fullName: fixtureName, phone: "09129999999", externalId },
  });
  expect(memberResponse.ok()).toBeTruthy();
  const member = await memberResponse.json();
  const nav = page.getByRole("navigation", { name: "منوی اصلی" });
  await nav.getByRole("button", { name: "افراد", exact: true }).click();
  await page.getByRole("button", { name: "ورود از Excel / CSV" }).click();
  await page.getByLabel("نوع اطلاعات فایل").selectOption("LOANS");
  await page.getByLabel("فایل Excel یا CSV").setInputFiles({
    name: externalId + ".csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `شماره قبلی وام,کد ملی یا همراه فرد,مبلغ وام ریال,تعداد اقساط,تاریخ صدور,اولین سررسید,روش سود,سود سالانه درصد\n${externalId},${externalId},1000000,12,${today()},${addJalaliMonths(today(), 1)},FLAT,12`,
    ),
  });
  await page.getByRole("button", { name: "بارگذاری و بررسی ستون‌ها" }).click();
  await expect(
    page.getByRole("combobox", { name: /^شماره قبلی وام/ }),
  ).toBeVisible();
  await page
    .getByLabel("شرح و علت ورود / به‌روزرسانی")
    .fill("ورود آزمایشی مرورگر " + stamp);
  await page.getByRole("button", { name: "اعتبارسنجی و پیش‌نمایش" }).click();
  await expect(page.getByRole("status")).toHaveText(/پیش‌نمایش ورود آماده شد/);
  await expect(
    page.getByRole("button", { name: "تأیید و اعمال نهایی" }),
  ).toBeEnabled();
  await page.screenshot({
    path: "artifacts/import-preview.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "تأیید و اعمال نهایی" }).click();
  await expect(
    page.getByText("این فایل اعمال شده است و دوباره اعمال نمی‌شود.", {
      exact: false,
    }),
  ).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "بستن", exact: true })
    .click();
  const data = await (await page.request.get("/api/bootstrap")).json();
  const future = data.loans.find((l: any) => l.externalId === externalId);
  expect(future).toBeTruthy();
  await page.goto("/#loans/" + future.id);
  await page
    .getByRole("button", { name: "اصلاح مالی وام", exact: true })
    .click();
  await page.getByLabel("تعداد اقساط جدید").fill("6");
  await page.getByLabel("علت اصلاح مالی").fill("اصلاح تعداد اقساط آزمایشی");
  await page
    .getByRole("button", { name: "پیش‌نمایش اصلاح", exact: true })
    .click();
  await page.getByRole("button", { name: "تأیید و ثبت نسخه جدید" }).click();
  await expect(page.getByRole("status")).toHaveText(
    /نسخه جدید و سند اصلاح وام ثبت شد/,
  );
  await page
    .getByRole("button", { name: "تسویه زودهنگام", exact: true })
    .click();
  await page.getByLabel("نوع دریافت تسویه").selectOption("CASH");
  const settlementReason = "تسویه مرورگر " + stamp;
  await page.getByLabel("علت و شرح سند").fill(settlementReason);
  await expect(
    page.getByRole("button", { name: "ارسال برای تأیید", exact: true }),
  ).toBeEnabled();
  await page.screenshot({
    path: "artifacts/settlement-preview.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "ارسال برای تأیید", exact: true })
    .click();
  await expect(page.getByRole("status")).toHaveText(/درخواست برای بررسی/);
  await approve(page, settlementReason);
  const settled = await (
    await page.request.get("/api/loans/" + future.id)
  ).json();
  expect(settled.remaining).toBe("0");
  expect(settled.payments[0].method).toBe("CASH");
  expect(settled.revisions).toHaveLength(2);

  const lateResponse = await page.request.post("/api/loans", {
    data: {
      memberId: member.id,
      principal: "1200000",
      count: 3,
      annualRate: 0,
      interestMethod: "ZERO",
      penaltyRate: 6,
      penaltyMode: "SIMPLE",
      firstDue: addJalaliMonths(today(), -1),
      issuedOn: addJalaliMonths(today(), -2),
    },
  });
  expect(lateResponse.ok()).toBeTruthy();
  const late = await lateResponse.json();
  await page.goto("/#loans/" + late.id);
  await page.reload();
  await relogin(page);
  await page
    .getByRole("button", { name: "بخشودگی دیرکرد", exact: true })
    .click();
  await page.getByLabel("مبلغ بخشودگی (ریال)").fill("100");
  const waiverReason = "بخشودگی مرورگر " + stamp;
  await page.getByLabel("علت و شرح سند").fill(waiverReason);
  await page
    .getByRole("button", { name: "ارسال برای تأیید", exact: true })
    .click();
  await expect(page.getByRole("status")).toHaveText(/درخواست برای بررسی/);
  await approve(page, waiverReason);
  await page.goto("/#loans/" + late.id);
  await page
    .getByRole("button", { name: "جابه‌جایی سررسید", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "سررسید جدید قسط انتخابی (شمسی)" })
    .fill(toJalali(addJalaliMonths(today(), 1)));
  await page.getByLabel("علت تغییر سررسید").fill("مهلت آزمایشی مرورگر");
  await page.getByRole("button", { name: "ثبت سند جابه‌جایی" }).click();
  await expect(page.getByRole("status")).toHaveText(/سند تغییر سررسید ثبت شد/);
  await page.getByRole("button", { name: "ثبت پیگیری", exact: true }).click();
  await page.getByLabel("نتیجه پیگیری").selectOption("PROMISE");
  await page.getByLabel("شرح پیگیری").fill("وعده پرداخت آزمایشی مرورگر");
  await page.getByLabel("مبلغ وعده پرداخت (ریال)").fill("50000");
  await page.getByRole("button", { name: "ثبت سند پیگیری" }).click();
  await expect(page.getByRole("status")).toHaveText(/پیگیری و سند آن ثبت شد/);
  await page
    .getByRole("main")
    .getByRole("button", { name: "پیگیری وصول", exact: true })
    .click();
  await expect(
    page.getByText("وعده پرداخت آزمایشی مرورگر", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "اصلاح / بستن با سند جدید" }).click();
  await page.getByLabel("وضعیت پیگیری").selectOption("DONE");
  await page.getByLabel("علت اصلاح پیگیری").fill("بستن آزمایشی پیگیری");
  await page.getByRole("button", { name: "ثبت سند پیگیری" }).click();
  await expect(page.getByText("نسخه قبلی", { exact: true })).toBeVisible();
  await page.screenshot({
    path: "artifacts/collections-history.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "اسناد و نسخه‌ها", exact: true })
    .click();
  await expect(
    page.getByRole("cell", { name: "جابه‌جایی سررسید", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("table")
    .getByRole("button", { name: "سند", exact: true })
    .first()
    .click();
  await expect(page.getByText("قبل از تغییر", { exact: true })).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "بستن", exact: true })
    .last()
    .click();
  await page.getByRole("button", { name: "مدارک", exact: true }).click();
  await expect(page.getByLabel("انتخاب فایل")).toBeDisabled();
  await page
    .getByRole("button", { name: "یادآوری پیامکی", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "ثبت در صف ارسال", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "انصراف", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "اسناد و نسخه‌ها", exact: true })
    .click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/operations-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const reverseReason = "برگشت رسید تاریخی مرورگر " + stamp;
  const cancel = await page.request.post("/api/requests", {
    data: {
      kind: "VOID_PAYMENT",
      targetId: settled.payments[0].id,
      reason: reverseReason,
    },
  });
  expect(cancel.ok()).toBeTruthy();
  await page.reload();
  await relogin(page);
  await approve(page, reverseReason);
  const amendment = await page.request.post(
    "/api/loans/" + future.id + "/amend",
    {
      data: {
        principal: "1000000",
        count: 4,
        annualRate: 0,
        interestMethod: "ZERO",
        firstDue: addJalaliMonths(today(), 1),
        issuedOn: today(),
        reason: "نسخه جدید پس از برگشت رسید",
      },
    },
  );
  expect(amendment.ok()).toBeTruthy();
  await page.goto("/#loans/" + future.id);
  await page.reload();
  await relogin(page);
  await page.getByRole("button", { name: /سوابق دریافت/ }).click();
  await page
    .getByRole("table")
    .getByRole("button", { name: "رسید", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "رسید دریافت وجه", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("dialog").getByRole("table").getByRole("row"),
  ).toHaveCount(7);
  expect(errors).toEqual([]);
});
