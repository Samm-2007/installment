import { afterEach, beforeEach, expect, test } from "bun:test";
import { withSmsOptOut } from "@mehran/domain";
import { sendSms as sendSmsAt, smsStatus } from "../src/sms";

const sendSms = (message: Parameters<typeof sendSmsAt>[0]) => sendSmsAt(message, new Date("2026-11-24T12:00:00+03:30"));
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
const message = {
  phone: "09934458663",
  text: "مشتری گرامی صندوق قرض الحسنه مادر، قسط شماره ۱ شما سررسید شده است. لطفاً در اسرع وقت نسبت به پرداخت آن اقدام فرمایید.",
  id: "sms-test",
};

beforeEach(() => {
  process.env.SMS_PROVIDER = "kavenegar";
  process.env.SMS_API_KEY = "test-key";
  delete process.env.SMS_SENDER;
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of ["SMS_PROVIDER", "SMS_API_KEY", "SMS_SENDER"]) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

test("direct send preserves Persian text and omits an unset sender", async () => {
  expect(smsStatus().configured).toBe(true);
  globalThis.fetch = (async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    expect(String(url)).toBe("https://api.kavenegar.com/v1/test-key/sms/send.json");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ "Content-Type": "application/x-www-form-urlencoded" });
    const body = new URLSearchParams(String(init?.body));
    expect(body.get("receptor")).toBe(message.phone);
    expect(body.get("message")).toBe(withSmsOptOut(message.text));
    expect(body.has("sender")).toBe(false);
    expect(body.has("template")).toBe(false);
    return Response.json({ return: { status: 200 }, entries: [{ messageid: 123 }] });
  }) as unknown as typeof fetch;
  expect(await sendSms(message)).toMatchObject({ status: "SENT", providerId: "123" });
});

test("explicit sender is passed to Kavenegar", async () => {
  process.env.SMS_SENDER = " 10004346 ";
  globalThis.fetch = (async (_url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    expect(new URLSearchParams(String(init?.body)).get("sender")).toBe("10004346");
    return Response.json({ return: { status: 200 }, entries: [{ messageid: 124 }] });
  }) as unknown as typeof fetch;
  expect((await sendSms(message)).providerId).toBe("124");
});

test("insufficient credit is a definite failure and is not retried automatically", async () => {
  globalThis.fetch = (async () => Response.json({
    return: { status: 418, message: "اعتبار شما کافی نمی باشد" }, entries: null,
  }, { status: 418 })) as unknown as typeof fetch;
  try {
    await sendSms(message);
    throw new Error("Expected credit failure");
  } catch (error) {
    expect(error).toMatchObject({ uncertain: false, retryable: false });
    expect((error as Error).message).toContain("418");
  }
});

test("a lost response is uncertain to prevent automatic duplicate sends", async () => {
  globalThis.fetch = (async () => { throw new Error("connection lost"); }) as unknown as typeof fetch;
  await expect(sendSms(message)).rejects.toMatchObject({ uncertain: true, retryable: false });
});

test("a missing API key blocks sending before any network request", async () => {
  process.env.SMS_API_KEY = " ";
  globalThis.fetch = (async () => { throw new Error("must not fetch"); }) as unknown as typeof fetch;
  expect(smsStatus().configured).toBe(false);
  await expect(sendSms(message)).rejects.toMatchObject({ uncertain: false, retryable: false });
});

test("night sending is blocked before fetch and provides the next morning", async () => {
  let called = false;
  globalThis.fetch = (async () => { called = true; throw new Error("must not fetch"); }) as unknown as typeof fetch;
  await expect(sendSmsAt(message, new Date("2026-11-24T22:00:00+03:30"))).rejects.toMatchObject({
    uncertain: false, retryable: false, availableAt: new Date("2026-11-25T07:00:00+03:30"),
  });
  expect(called).toBe(false);
});
