import { test, expect, type Page } from "@playwright/test";
import { today, toJalali } from "../../packages/domain/src";
import { mkdir } from "node:fs/promises";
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
  if (result.status !== 0) throw new Error("UI fixture cleanup failed");
});

test("complete installment-book workflow on the Docker stack", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mkdir("artifacts", { recursive: true });
  await page.goto("/");
  await page.getByLabel("نام کاربری").fill("admin");
  await page
    .getByLabel("رمز عبور")
    .fill(process.env.ADMIN_PASSWORD ?? "Mehran@1405");
  await page.getByRole("button", { name: "ورود به دفترچه اقساط" }).click();
  await expect(
    page.getByRole("heading", { name: "داشبورد مدیریتی", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/dashboard-desktop.png",
    fullPage: true,
  });

  const nav = page.getByRole("navigation", { name: "منوی اصلی" });
  await nav.getByRole("button", { name: "افراد", exact: true }).click();
  await page.getByRole("button", { name: "ثبت فرد جدید", exact: true }).click();
  const name = "عضو آزمون رابط " + Date.now();
  fixtureName = name;
  await page.getByLabel("نام و نام خانوادگی").fill(name);
  await page.getByLabel("تلفن همراه").fill("09129999999");
  await page.getByLabel("مشخصات ضامن").fill("ضامن آزمایشی");
  await page.getByRole("button", { name: "ذخیره مشخصات" }).click();
  await expect(page.getByRole("status")).toHaveText(/مشخصات فرد ذخیره شد/);
  await page
    .getByRole("textbox", { name: "جستجوی نام، کد ملی یا شماره همراه" })
    .fill(name);
  await expect(
    page.getByRole("table").getByText(name, { exact: true }),
  ).toBeVisible();

  await nav
    .getByRole("button", { name: "وام‌ها و اقساط", exact: true })
    .click();
  await page.getByRole("button", { name: /ثبت وام جدید ایجاد وام/ }).click();
  const memberOption = await page
    .getByLabel("وام‌گیرنده")
    .locator("option")
    .filter({ hasText: name })
    .getAttribute("value");
  await page.getByLabel("وام‌گیرنده").selectOption(memberOption!);
  await page.getByLabel("مبلغ وام (ریال)").fill("1000000");
  await page.getByLabel("تعداد اقساط ماهانه").fill("3");
  await page.getByLabel("روش محاسبه سود").selectOption("ZERO");
  await page.getByLabel("اولین سررسید (شمسی)").fill(toJalali(today()));
  await page.getByRole("button", { name: "محاسبه و پیش‌نمایش اقساط" }).click();
  await expect(
    page.getByRole("heading", { name: "پیش‌نمایش دفترچه اقساط" }),
  ).toBeVisible();
  await expect(page.getByRole("table").last().getByRole("row")).toHaveCount(4);
  await page.getByRole("button", { name: "تأیید و ثبت وام" }).click();
  await expect(
    page.getByRole("heading", { name: /دفترچه اقساط وام/ }),
  ).toBeVisible();
  const bookURL = page.url();
  await page
    .getByRole("table")
    .getByRole("button", { name: "پرداخت", exact: true })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByLabel("مبلغ دریافتی (ریال)")).toHaveValue("333,333");
  await page.getByLabel("مبلغ دریافتی (ریال)").fill("100000");
  await page.getByLabel("شماره پیگیری / رسید بانکی").fill("UI-PARTIAL");
  await page.screenshot({
    path: "artifacts/payment-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "ثبت پرداخت", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText(/پرداخت ثبت شد/);
  await expect(
    page.getByRole("table").getByText("پرداخت ناقص", { exact: true }),
  ).toHaveCount(1);

  await page.getByLabel("انتخاب قسط 1", { exact: true }).check();
  await page.getByLabel("انتخاب قسط 2", { exact: true }).check();
  await page.getByRole("button", { name: /قسط انتخاب‌شده/ }).click();
  await expect(page.getByLabel("مبلغ دریافتی (ریال)")).toHaveValue("566,666");
  await page.getByRole("button", { name: "ثبت پرداخت", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("table").getByText("پرداخت کامل", { exact: true }),
  ).toHaveCount(2);
  await page.screenshot({ path: "artifacts/book-desktop.png", fullPage: true });

  const csvDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "خروجی CSV", exact: true }).click();
  const file = await csvDownload;
  expect(file.suggestedFilename()).toMatch(/loan-.*\.csv/);
  await page.getByRole("button", { name: /سوابق دریافت/ }).click();
  await page
    .getByRole("table")
    .getByRole("button", { name: "رسید", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "رسید دریافت وجه", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/receipt-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "بستن", exact: true }).last().click();
  await page
    .getByRole("table")
    .getByRole("button", { name: "درخواست لغو", exact: true })
    .first()
    .click();
  await page.getByLabel("علت درخواست").fill("آزمون لغو دریافت رابط " + name);
  await page.getByRole("button", { name: "ارسال درخواست" }).click();
  await expect(page.getByRole("status")).toHaveText(
    /درخواست به کارتابل ارسال شد/,
  );

  await nav.getByRole("button", { name: /کارتابل/ }).click();
  const card = page
    .locator(".request")
    .filter({ hasText: "آزمون لغو دریافت رابط " + name });
  await card.getByRole("button", { name: "تأیید", exact: true }).click();
  await page
    .getByRole("button", { name: "تأیید و اعمال", exact: true })
    .click();
  await expect(page.getByRole("status")).toHaveText(/نتیجه بررسی ثبت شد/);
  await page.goto(bookURL);
  await relogin(page);
  await expect(
    page.getByRole("table").getByText("پرداخت ناقص", { exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("table").getByText("پرداخت کامل", { exact: true }),
  ).toHaveCount(0);

  // Verify the actual print layout without opening an OS print dialog.
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.getByRole("button", { name: "چاپ دفترچه", exact: true }).click();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#print-root")).toBeVisible();
  await expect(page.locator("#print-root table tbody tr")).toHaveCount(3);
  await page.screenshot({ path: "artifacts/book-print.png", fullPage: true });
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

  await nav.getByRole("button", { name: "تنظیمات", exact: true }).click();
  await page.getByText("دیرکرد و دسته‌بندی معوقات", { exact: true }).click();
  await expect(page.getByLabel("نرخ دیرکرد ماهانه (درصد)")).toHaveValue("6");
  await page.getByLabel("نرخ دیرکرد ماهانه (درصد)").fill("6.5");
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/settings") &&
        r.request().method() === "PUT" &&
        r.status() === 200,
    ),
    page.getByRole("button", { name: "ذخیره تنظیمات" }).click(),
  ]);
  await expect(page.getByRole("status")).toHaveText(/تنظیمات ذخیره شد/);
  await page.getByLabel("نرخ دیرکرد ماهانه (درصد)").fill("6");
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/settings") &&
        r.request().method() === "PUT" &&
        r.status() === 200,
    ),
    page.getByRole("button", { name: "ذخیره تنظیمات" }).click(),
  ]);
  await expect(page.getByRole("status")).toHaveText(/تنظیمات ذخیره شد/);
  await page.screenshot({
    path: "artifacts/settings-desktop.png",
    fullPage: true,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await nav
    .getByRole("button", { name: "داشبورد مدیریتی", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "داشبورد مدیریتی", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/dashboard-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
