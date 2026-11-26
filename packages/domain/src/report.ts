import Decimal from "decimal.js";

export type ReportInstallment = {
  principal: string;
  interest: string;
  paidBase: string;
  paidPenalty: string;
  creditedBase: string;
  waivedPenalty: string;
  base: string;
  penalty: string;
  remaining: string;
};

export function repaymentSummary(installments: readonly ReportInstallment[]) {
  let paidPrincipal = new Decimal(0),
    paidInterest = new Decimal(0),
    paidPenalty = new Decimal(0),
    remainingBase = new Decimal(0),
    penalty = new Decimal(0),
    interestRebate = new Decimal(0),
    waivedPenalty = new Decimal(0),
    paidCount = 0;
  for (const row of installments) {
    const principal = new Decimal(row.principal);
    // A rebate reduces interest, never cash received. Split partial cash payments
    // proportionally over principal and the interest left after that rebate.
    const netInterest = Decimal.max(
      0,
      new Decimal(row.interest).minus(row.creditedBase),
    );
    const netAmount = principal.plus(netInterest);
    const principalPayment = netAmount.isZero()
      ? new Decimal(0)
      : Decimal.min(
          principal,
          new Decimal(row.paidBase).mul(principal).div(netAmount).round(),
        );
    paidPrincipal = paidPrincipal.plus(principalPayment);
    paidInterest = paidInterest.plus(
      new Decimal(row.paidBase).minus(principalPayment),
    );
    paidPenalty = paidPenalty.plus(row.paidPenalty);
    remainingBase = remainingBase.plus(row.base);
    penalty = penalty.plus(row.penalty);
    interestRebate = interestRebate.plus(row.creditedBase);
    waivedPenalty = waivedPenalty.plus(row.waivedPenalty);
    if (new Decimal(row.remaining).isZero()) paidCount++;
  }
  return {
    paidPrincipal: paidPrincipal.toFixed(0),
    paidInterest: paidInterest.toFixed(0),
    paidPenalty: paidPenalty.toFixed(0),
    paidBase: paidPrincipal.plus(paidInterest).toFixed(0),
    totalPaid: paidPrincipal.plus(paidInterest).plus(paidPenalty).toFixed(0),
    remainingBase: remainingBase.toFixed(0),
    penalty: penalty.toFixed(0),
    remaining: remainingBase.plus(penalty).toFixed(0),
    interestRebate: interestRebate.toFixed(0),
    waivedPenalty: waivedPenalty.toFixed(0),
    count: installments.length,
    paidCount,
    remainingCount: installments.length - paidCount,
  };
}
