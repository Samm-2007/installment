export const deliveryState = (code: number) => {
  if (code === 10) return "DELIVERED";
  if ([1, 2, 4, 5].includes(code)) return "PENDING";
  if (code === 6) return "FAILED";
  if (code === 11) return "UNDELIVERED";
  if (code === 13) return "CANCELLED";
  if (code === 14) return "BLOCKED";
  if (code === 100) return "INVALID";
  return "UNCONFIRMED";
};
export type ProviderStatus = {
  messageid: number;
  status: number;
  statustext: string;
};
export async function kavenegarStatuses(
  ids: string[],
): Promise<ProviderStatus[]> {
  try {
    const response = await fetch(
      `https://api.kavenegar.com/v1/${encodeURIComponent(process.env.SMS_API_KEY!.trim())}/sms/status.json`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ messageid: ids.join(",") }),
        signal: AbortSignal.timeout(15000),
      },
    );
    const data = (await response.json()) as any;
    if (
      !response.ok ||
      data.return?.status !== 200 ||
      !Array.isArray(data.entries)
    )
      throw new Error("invalid status response");
    return data.entries
      .filter(
        (entry: any) =>
          ids.includes(String(entry?.messageid)) &&
          Number.isInteger(entry?.status),
      )
      .map((entry: any) => ({
        messageid: entry.messageid,
        status: entry.status,
        statustext: String(entry.statustext ?? "").slice(0, 250),
      }));
  } catch {
    // Never expose the request URL: Kavenegar embeds the API key in its path.
    throw new Error(
      "استعلام وضعیت تحویل از کاوه‌نگار ناموفق بود؛ بعداً دوباره بررسی کنید",
    );
  }
}
