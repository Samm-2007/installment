import { describe, expect, test } from "bun:test";
import { assess, repaymentSummary, type ReportInstallment } from "./src";

const row = (
  overrides: Partial<ReportInstallment> = {},
): ReportInstallment => ({
  principal: "1000",
  interest: "200",
  paidBase: "0",
  paidPenalty: "0",
  creditedBase: "0",
  waivedPenalty: "0",
  base: "1200",
  penalty: "0",
  remaining: "1200",
  ...overrides,
});

describe("customer repayment report", () => {
  test("totals multiple loans and keeps partial installments in remaining count", () => {
    const result = repaymentSummary([
      row({ paidBase: "1200", paidPenalty: "60", base: "0", remaining: "0" }),
      row({
        paidBase: "300",
        paidPenalty: "10",
        base: "900",
        penalty: "30",
        remaining: "930",
      }),
      row(),
    ]);
    expect(result).toMatchObject({
      paidPrincipal: "1250",
      paidInterest: "250",
      paidPenalty: "70",
      paidBase: "1500",
      totalPaid: "1570",
      remainingBase: "2100",
      penalty: "30",
      remaining: "2130",
      count: 3,
      paidCount: 1,
      remainingCount: 2,
    });
  });

  test("rebates and waivers settle balances without becoming cash payments", () => {
    const result = repaymentSummary([
      row({
        creditedBase: "200",
        waivedPenalty: "60",
        paidBase: "1000",
        base: "0",
        remaining: "0",
      }),
    ]);
    expect(result).toMatchObject({
      paidPrincipal: "1000",
      paidInterest: "0",
      totalPaid: "1000",
      paidPenalty: "0",
      interestRebate: "200",
      waivedPenalty: "60",
      paidCount: 1,
    });
    expect(
      repaymentSummary([
        row({
          creditedBase: "100",
          paidBase: "550",
          base: "550",
          remaining: "550",
        }),
      ]),
    ).toMatchObject({
      paidPrincipal: "500",
      paidInterest: "50",
      remainingCount: 1,
    });
  });

  test("uses assessed cash only, excluding future ledger events", () => {
    const balance = assess(
      "1200",
      "2026-01-01",
      { penaltyRate: "0", penaltyMode: "SIMPLE", graceDays: 0 },
      [
        { paidOn: "2026-01-02", base: "300", penalty: "0" },
        { paidOn: "2026-03-01", base: "900", penalty: "0" },
      ],
      "2026-02-01",
    );
    expect(repaymentSummary([row(balance)])).toMatchObject({
      totalPaid: "300",
      remaining: "900",
      paidCount: 0,
    });
  });

  test("handles zero-interest, penalty-only balances, and rounding in rials", () => {
    expect(
      repaymentSummary([
        row({
          interest: "0",
          paidBase: "1000",
          base: "0",
          penalty: "20",
          remaining: "20",
        }),
      ]),
    ).toMatchObject({
      paidPrincipal: "1000",
      paidInterest: "0",
      paidCount: 0,
      remainingCount: 1,
      remaining: "20",
    });
    expect(
      repaymentSummary([
        row({
          principal: "2",
          interest: "1",
          paidBase: "1",
          base: "2",
          remaining: "2",
        }),
      ]),
    ).toMatchObject({ paidPrincipal: "1", paidInterest: "0", totalPaid: "1" });
    expect(
      repaymentSummary([
        row({
          principal: "0",
          interest: "200",
          creditedBase: "200",
          base: "0",
          remaining: "0",
        }),
      ]),
    ).toMatchObject({ totalPaid: "0", paidCount: 1 });
    expect(repaymentSummary([])).toMatchObject({
      totalPaid: "0",
      remaining: "0",
      count: 0,
      remainingCount: 0,
    });
  });
});
