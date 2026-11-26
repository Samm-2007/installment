import { test, expect } from "@playwright/test";
import { money } from "../../packages/domain/src";

const member = {
  id: "report-member",
  fullName: "مشتری گزارش آزمایشی",
  phone: "09120000001",
  nationalId: "0012345678",
  address: "تهران",
  guarantor: "",
  notes: "",
};
const emptyMember = {
  ...member,
  id: "empty-member",
  fullName: "مشتری بدون وام",
};
const installment = (id: string, overrides = {}) => ({
  id,
  index: 1,
  dueDate: "2026-01-01",
  originalDueDate: "2026-01-01",
  principal: "1000",
  interest: "200",
  amount: "1200",
  paidBase: "0",
  paidPenalty: "0",
  creditedBase: "0",
  waivedPenalty: "0",
  base: "1200",
  penalty: "0",
  remaining: "1200",
  lateDays: 0,
  status: "PENDING",
  ...overrides,
});
const loan = (id: string, overrides = {}) => ({
  id,
  number: 1,
  externalId: id,
  memberId: member.id,
  member,
  principal: "2000",
  total: "2400",
  count: 2,
  annualRate: "12",
  interestMethod: "FLAT",
  penaltyRate: "6",
  penaltyMode: "SIMPLE",
  graceDays: 0,
  firstDue: "2026-01-01",
  revision: 1,
  paid: "1500",
  paidPenalty: "70",
  penalty: "30",
  remaining: "930",
  remainingBase: "900",
  status: "ACTIVE",
  interestRebate: "0",
  waivedPenalty: "0",
  installments: [
    installment(id + "-1", {
      paidBase: "1200",
      paidPenalty: "60",
      base: "0",
      remaining: "0",
      status: "PAID",
    }),
    installment(id + "-2", {
      index: 2,
      paidBase: "300",
      paidPenalty: "10",
      base: "900",
      penalty: "30",
      remaining: "930",
      status: "PARTIAL",
    }),
  ],
  payments: [],
  adjustments: [],
  revisions: [],
  dueChanges: [],
  settlements: [],
  historicalInstallments: [],
  followUps: [],
  ...overrides,
});
const loans = [
  loan("active-loan"),
  loan("settled-loan", {
    principal: "1000",
    total: "1200",
    count: 1,
    paid: "1000",
    paidPenalty: "0",
    penalty: "0",
    remaining: "0",
    remainingBase: "0",
    status: "SETTLED",
    interestRebate: "200",
    waivedPenalty: "60",
    installments: [
      installment("settled-1", {
        paidBase: "1000",
        creditedBase: "200",
        waivedPenalty: "60",
        base: "0",
        remaining: "0",
        status: "PAID",
      }),
    ],
  }),
  loan("other-member-loan", { memberId: "someone-else" }),
];

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      json: path.endsWith("/bootstrap")
        ? {
            user: { id: "test", name: "اپراتور آزمایش", role: "OPERATOR" },
            settings: { organization: "صندوق آزمایش" },
            members: [member, emptyMember],
            loans,
            requests: [],
            users: [],
            services: {
              storage: { configured: false, maxBytes: 1000000 },
              sms: { configured: false },
            },
          }
        : path.endsWith("/attachments") || path.endsWith("/documents")
          ? []
          : {},
    });
  });
  await page.goto("/#members");
  await page.getByLabel("رمز عبور").fill("report-fixture");
  await page.getByRole("button", { name: "ورود به دفترچه اقساط" }).click();
});

test("customer report reconciles loans, counts, CSV and full print detail", async ({
  page,
}) => {
  const row = page.getByRole("row").filter({ hasText: member.fullName });
  await row
    .getByRole("button", { name: "گزارش پرونده مشتری", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  const report = dialog.getByRole("article", { name: "گزارش پرونده مشتری" });
  await expect(
    report.getByText("other-member-loan", { exact: false }),
  ).toHaveCount(0);
  await expect(report.locator(".report-loan")).toHaveCount(2);
  const summary = report.locator(".repayment-values").first();
  for (const [label, value] of [
    ["اصل پرداخت‌شده", "2250"],
    ["سود پرداخت‌شده", "250"],
    ["جریمه پرداخت‌شده", "70"],
    ["کل وجه پرداخت‌شده", "2570"],
    ["مانده کل وام با جریمه", "930"],
    ["تخفیف سود", "200"],
    ["جریمه بخشوده‌شده", "60"],
  ]) {
    await expect(
      summary
        .locator("div")
        .filter({ has: page.getByText(label, { exact: true }) })
        .locator("dd"),
    ).toContainText(money(value));
  }
  await expect(report.locator(".report-counts").first()).toContainText(
    "کل اقساط: ۳",
  );
  await expect(report.locator(".report-counts").first()).toContainText(
    "اقساط پرداخت‌شده: ۲",
  );
  await expect(report.locator(".report-counts").first()).toContainText(
    "اقساط باقی‌مانده: ۱",
  );
  await report.locator("summary").first().click();
  await expect(
    report.getByRole("cell", { name: "پرداخت ناقص", exact: true }),
  ).toBeVisible();

  const downloaded = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "خروجی گزارش CSV" }).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe("member-report-member-report.csv");
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const csv = Buffer.concat(chunks).toString("utf8");
  expect(csv).toContain(
    '"2250","250","2500","70","2570","900","30","930","200","60","3","2","1"',
  );
  expect(csv).not.toContain("other-member-loan");

  await page.evaluate(() => {
    window.print = () => {};
  });
  await dialog.getByRole("button", { name: "چاپ گزارش / ذخیره PDF" }).click();
  await page.emulateMedia({ media: "print" });
  await page.setViewportSize({ width: 794, height: 1123 });
  const printed = page.locator("#print-root");
  await expect(printed).toBeVisible();
  await expect(printed.locator("table tbody tr")).toHaveCount(3);
  await expect(
    printed.getByRole("cell", { name: "پرداخت ناقص", exact: true }),
  ).toBeVisible();
  expect(
    await printed
      .locator(".table-wrap")
      .evaluateAll((tables) =>
        tables.every((table) => table.scrollWidth <= table.clientWidth + 1),
      ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/member-report-print.png",
    fullPage: true,
  });
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await report.evaluate(
      (element) => element.scrollWidth <= element.clientWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/member-report-mobile.png",
    fullPage: true,
  });
  await dialog.getByRole("button", { name: "بستن", exact: true }).click();

  await row.getByRole("button", { name: "پرونده", exact: true }).click();
  await expect(
    page.locator(".member-detail").getByRole("article"),
  ).toBeVisible();
  await page.locator(".member-loans button").first().click();
  await expect(page.getByRole("heading", { name: /دفترچه اقساط وام/ })).toBeVisible();
  await page
    .getByRole("button", { name: "گزارش پرونده مشتری", exact: true })
    .click();
  await expect(page.getByRole("dialog").locator(".report-loan")).toHaveCount(2);
});

test("customer without loans has zero balances and no installment rows", async ({
  page,
}) => {
  await page
    .getByRole("row")
    .filter({ hasText: emptyMember.fullName })
    .getByRole("button", { name: "گزارش پرونده مشتری" })
    .click();
  const report = page.getByRole("dialog").getByRole("article");
  await expect(
    report.getByText("برای این مشتری وامی ثبت نشده است."),
  ).toBeVisible();
  await expect(report.locator(".repayment-values dd")).toHaveCount(10);
  for (const value of await report
    .locator(".repayment-values dd")
    .allTextContents())
    expect(value).toBe("۰ ریال");
  await expect(report.locator(".report-counts")).toContainText(
    "اقساط باقی‌مانده: ۰",
  );
});
