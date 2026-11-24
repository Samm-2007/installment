import { afterEach, expect, test } from "bun:test";
import { deliveryState, kavenegarStatuses } from "../src/sms-delivery";
const originalFetch = globalThis.fetch;
const originalKey = process.env.SMS_API_KEY;
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.SMS_API_KEY;
  else process.env.SMS_API_KEY = originalKey;
});
test("carrier acceptance remains pending and every documented terminal status is distinct", () => {
  for (const code of [0, 1, 2, 4, 5]) expect(deliveryState(code)).toBe("PENDING");
  for (const [code, state] of [
    [10, "DELIVERED"],
    [6, "FAILED"],
    [11, "UNDELIVERED"],
    [13, "CANCELLED"],
    [14, "BLOCKED"],
  ] as const)
    expect(deliveryState(code)).toBe(state);
  expect(deliveryState(999)).toBe("UNCONFIRMED");
});
test("a transient 100 remains unconfirmed until 48 hours after actual send", () => {
  const now = new Date("2026-11-24T18:30:00Z");
  expect(deliveryState(100)).toBe("UNCONFIRMED");
  expect(deliveryState(100, new Date(now.getTime() - 15000), now)).toBe("UNCONFIRMED");
  expect(deliveryState(100, new Date(now.getTime() - 48 * 60 * 60 * 1000), now)).toBe("INVALID");
});
test("delivery lookup batches ids and ignores unrequested messages", async () => {
  process.env.SMS_API_KEY = "fixture-key";
  globalThis.fetch = (async (
    url: Parameters<typeof fetch>[0],
    init?: RequestInit,
  ) => {
    expect(String(url)).toEndWith("/sms/status.json");
    expect(init?.method).toBe("POST");
    expect(new URLSearchParams(String(init?.body)).get("messageid")).toBe(
      "123,456",
    );
    return Response.json({
      return: { status: 200 },
      entries: [
        { messageid: 123, status: 5, statustext: "ارسال به مخابرات" },
        { messageid: 789, status: 10 },
      ],
    });
  }) as unknown as typeof fetch;
  expect(await kavenegarStatuses(["123", "456"])).toEqual([
    { messageid: 123, status: 5, statustext: "ارسال به مخابرات" },
  ]);
});
test("lookup failures never expose the API key or change send results", async () => {
  process.env.SMS_API_KEY = "fixture-secret";
  globalThis.fetch = (async () => {
    throw new Error("https://example.com/fixture-secret");
  }) as unknown as typeof fetch;
  await expect(kavenegarStatuses(["123"])).rejects.toThrow(
    "استعلام وضعیت تحویل",
  );
  globalThis.fetch = (async () =>
    Response.json(
      { return: { status: 403 } },
      { status: 403 },
    )) as unknown as typeof fetch;
  try {
    await kavenegarStatuses(["123"]);
  } catch (error) {
    expect((error as Error).message).not.toContain("fixture-secret");
  }
});
