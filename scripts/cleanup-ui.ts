import { db } from "../apps/api/src/db";
import { audit } from "../apps/api/src/service";
// Browser fixtures are archived with documents, never physically deleted.
export async function cleanup(name: string) {
  if (!/^عضو آزمون رابط \d+$/.test(name))
    throw new Error("Not a UI-test fixture");
  const members = await db.member.findMany({
    where: { fullName: name, phone: "09129999999", deletedAt: null },
  });
  for (const member of members)
    await db.$transaction(async (tx) => {
      const loans = await tx.loan.findMany({
          where: { memberId: member.id, deletedAt: null },
        }),
        reason = "بایگانی پرونده آزمایشی مرورگر؛ داده‌ها نگهداری می‌شوند";
      for (const loan of loans) {
        await tx.loan.update({
          where: { id: loan.id },
          data: { deletedAt: new Date() },
        });
        await audit(
          tx,
          "SYSTEM",
          "LOAN_TEST_ARCHIVED",
          loan.id,
          {},
          {
            entityType: "LOAN",
            loanId: loan.id,
            reason,
            before: loan,
            after: { ...loan, deletedAt: new Date() },
          },
        );
      }
      await tx.member.update({
        where: { id: member.id },
        data: { deletedAt: new Date() },
      });
      await audit(
        tx,
        "SYSTEM",
        "MEMBER_TEST_ARCHIVED",
        member.id,
        {},
        {
          entityType: "MEMBER",
          reason,
          before: member,
          after: { ...member, deletedAt: new Date() },
        },
      );
    });
}
if (import.meta.main) {
  try {
    await cleanup(process.argv[2] ?? "");
  } finally {
    await db.$disconnect();
  }
}
