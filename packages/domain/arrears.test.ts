import { expect, test } from "bun:test";
import { addDays, assess, categoryByDays, daysPastDue, installmentCategory } from "./src";

test("fixed bands have no overlap at 60, 180 and 540 days", () => {
  for (const [days, expected] of [
    [-1,"جاری"],[0,"جاری"],[1,"پس از سررسید"],[59,"پس از سررسید"],[60,"سررسید گذشته"],
    [179,"سررسید گذشته"],[180,"معوق"],[539,"معوق"],[540,"مشکوک‌الوصول"],[1000,"مشکوک‌الوصول"],
  ] as const) expect(categoryByDays(days)).toBe(expected);
});
test("classification uses the actual due date regardless of penalty grace", () => {
  const dueDate = "2026-01-01", asOf = addDays(dueDate, 180);
  const balance = assess("100000", dueDate, {penaltyRate:"6",penaltyMode:"SIMPLE",graceDays:365}, [], asOf);
  expect(balance.lateDays).toBe(0);
  expect(daysPastDue(dueDate, asOf)).toBe(180);
  expect(installmentCategory({dueDate,remaining:balance.remaining},asOf)).toBe("معوق");
});
test("partial payments keep age; settled installments are excluded", () => {
  const dueDate="2024-01-01", asOf=addDays(dueDate,540);
  expect(installmentCategory({dueDate,remaining:"1"},asOf)).toBe("مشکوک‌الوصول");
  expect(installmentCategory({dueDate,remaining:"0"},asOf)).toBe("تسویه‌شده");
  expect(daysPastDue(addDays(asOf,1),asOf)).toBe(0);
  expect(installmentCategory({dueDate:addDays(asOf,1),remaining:"1000"},asOf)).toBe("جاری");
});
