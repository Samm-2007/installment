import { expect, test } from "bun:test";
import { withSmsOptOut, smsSendingWindow } from "./src/index";

test("opt-out footer is added once and normalized to the required Persian digits", () => {
  for (const text of [
    "متن پیام",
    "متن پیام\nلغو۱۱",
    "متن پیام لغو11",
    "متن پیام\nلغو١١\nلغو۱۱  ",
  ])
    expect(withSmsOptOut(text)).toBe("متن پیام\nلغو۱۱");
  expect(withSmsOptOut(withSmsOptOut("پیام"))).toBe("پیام\nلغو۱۱");
});
test("sending window includes 07:00 through 21:59:59 Tehran", () => {
  for (const time of ["07:00:00", "12:00:00", "21:59:59"])
    expect(smsSendingWindow(new Date(`2026-11-24T${time}+03:30`)).allowed).toBe(
      true,
    );
  for (const time of ["00:00:00", "06:59:59", "22:00:00", "23:59:59"])
    expect(smsSendingWindow(new Date(`2026-11-24T${time}+03:30`)).allowed).toBe(
      false,
    );
});
test("next permitted time uses Tehran morning and crosses year boundaries", () => {
  expect(
    smsSendingWindow(
      new Date("2026-11-24T06:59:59+03:30"),
    ).nextAllowedAt.toISOString(),
  ).toBe("2026-11-24T03:30:00.000Z");
  expect(
    smsSendingWindow(
      new Date("2026-12-31T22:00:00+03:30"),
    ).nextAllowedAt.toISOString(),
  ).toBe("2027-01-01T03:30:00.000Z");
});
