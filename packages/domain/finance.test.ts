import { describe, test, expect } from "bun:test";
import {
  Decimal,
  addDays,
  addJalaliMonths,
  assess,
  fromJalali,
  penaltyFor,
  schedule,
  toJalali,
  type LoanTerms,
} from "./src";
const terms: LoanTerms = {
  principal: "400000000",
  annualRate: 18,
  interestMethod: "ANNUITY",
  count: 18,
  firstDue: fromJalali("1405/06/31"),
  penaltyRate: 6,
  penaltyMode: "COMPOUND",
  graceDays: 0,
};
describe("Jalali due dates", () => {
  test("timestamps near midnight use Tehran's business date", () => {
    expect(toJalali("2026-11-12T21:00:00.000Z")).toBe("1405/08/22");
    expect(toJalali("2026-11-12")).toBe("1405/08/21");
  });
  test("converts Persian digits and rejects impossible dates", () => {
    expect(toJalali(fromJalali("۱۴۰۵/۰۸/۲۵"))).toBe("1405/08/25");
    expect(() => fromJalali("1405/12/30")).toThrow();
    expect(() => fromJalali("1405/13/01")).toThrow();
  });
  test("clamps 31st to 30th without losing the original anchor", () => {
    const rows = schedule(terms);
    expect(toJalali(rows[0].dueDate)).toBe("1405/06/31");
    expect(toJalali(rows[1].dueDate)).toBe("1405/07/30");
    expect(toJalali(rows[2].dueDate)).toBe("1405/08/30");
  });
  test("handles leap Esfand and crosses year boundaries", () => {
    expect(toJalali(addJalaliMonths(fromJalali("1403/11/30"), 1))).toBe(
      "1403/12/30",
    );
    expect(toJalali(addJalaliMonths(fromJalali("1404/11/30"), 1))).toBe(
      "1404/12/29",
    );
    expect(toJalali(addJalaliMonths(fromJalali("1404/12/29"), 1))).toBe(
      "1405/01/29",
    );
  });
});
describe("loan schedules", () => {
  test("conserves principal exactly through rounding", () => {
    for (const interestMethod of ["ANNUITY", "FLAT", "ZERO"]) {
      const rows = schedule({
        ...terms,
        principal: "100000003",
        count: 17,
        interestMethod,
      });
      expect(
        rows.reduce((s, i) => s.plus(i.principal), new Decimal(0)).toFixed(0),
      ).toBe("100000003");
      expect(
        rows.every((i) =>
          new Decimal(i.principal).plus(i.interest).eq(i.amount),
        ),
      ).toBe(true);
    }
  });
  test("zero interest with final installment remainder", () => {
    const rows = schedule({
      ...terms,
      principal: 100,
      count: 3,
      interestMethod: "ZERO",
    });
    expect(rows.map((i) => i.amount)).toEqual(["33", "33", "34"]);
  });
  test("flat annual interest is time-proportional", () => {
    const rows = schedule({
      ...terms,
      principal: 1000000,
      count: 6,
      annualRate: 24,
      interestMethod: "FLAT",
    });
    expect(rows.reduce((s, i) => s + Number(i.interest), 0)).toBe(120000);
  });
  test("annuity monthly installment matches independent amortization", () => {
    const rows = schedule(terms);
    const p = 400000000,
      r = 0.18 / 12,
      n = 18,
      expected = Math.round((p * r) / (1 - Math.pow(1 + r, -n)));
    expect(Number(rows[0].amount)).toBe(expected);
    expect(rows.every((i) => Number(i.principal) > 0)).toBe(true);
  });
  test("rejects negative principal, invalid tenor and unknown method", () => {
    expect(() => schedule({ ...terms, principal: -1 })).toThrow();
    expect(() => schedule({ ...terms, count: 0 })).toThrow();
    expect(() => schedule({ ...terms, interestMethod: "UNKNOWN" })).toThrow();
  });
});
describe("penalty and ledger behavior", () => {
  const due = "2026-09-25",
    policy = { penaltyRate: 6, penaltyMode: "COMPOUND", graceDays: 0 };
  test("reproduces future-value example from reference screen", () => {
    expect(penaltyFor(26485752, 0, 25, 6, "COMPOUND").round().toFixed(0)).toBe(
      "1317816",
    );
  });
  test("simple monthly rate is prorated on a 30-day basis", () => {
    expect(penaltyFor(1000000, 0, 15, 6, "SIMPLE").round().toFixed(0)).toBe(
      "30000",
    );
  });
  test("no penalty before due date or during grace", () => {
    expect(
      assess("1000000", due, { ...policy, graceDays: 5 }, [], addDays(due, 5))
        .penalty,
    ).toBe("0");
  });
  test("partial payment accrues subsequently on the remaining balance", () => {
    const paidOn = addDays(due, 30),
      asOf = addDays(due, 60);
    const quote = assess(
      "1000000",
      due,
      { ...policy, penaltyMode: "SIMPLE" },
      [{ paidOn, base: "500000", penalty: "60000" }],
      asOf,
    );
    expect(quote.base).toBe("500000");
    expect(quote.penalty).toBe("30000");
    expect(quote.remaining).toBe("530000");
  });
  test("early full payment never accrues later penalties", () => {
    const q = assess(
      "1000000",
      due,
      policy,
      [{ paidOn: addDays(due, -1), base: "1000000", penalty: "0" }],
      addDays(due, 100),
    );
    expect(q.remaining).toBe("0");
  });
  test("as-of quotes ignore later payments", () => {
    const q = assess(
      "1000000",
      due,
      policy,
      [{ paidOn: addDays(due, 30), base: "1000000", penalty: "60000" }],
      due,
    );
    expect(q.base).toBe("1000000");
  });
  test("manual adjustment and payment reconcile", () => {
    const q = assess(
      "1000000",
      due,
      policy,
      [
        {
          paidOn: addDays(due, 30),
          base: "1000000",
          penalty: "10000",
          adjustment: "-50000",
        },
      ],
      addDays(due, 30),
    );
    expect(q.remaining).toBe("0");
  });
  test("compound balance is unchanged by splitting accrual intervals", () => {
    const first = penaltyFor(1000000, 0, 12, 6, "COMPOUND");
    const next = penaltyFor(1000000, first, 18, 6, "COMPOUND");
    expect(next.round().toFixed(0)).toBe("60000");
  });
});
