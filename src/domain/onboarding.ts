import { prisma } from "@/lib/db";

/** The first-run checklist: three steps that tick themselves from the user's data. */
export async function onboardingProgress(userId: string) {
  const [user, accounts, incomes, bills, imported] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { isGuest: true, onboardingDismissedAt: true } }),
    prisma.account.count({ where: { userId } }),
    prisma.income.count({ where: { userId } }),
    prisma.bill.count({ where: { userId } }),
    prisma.importedRow.count({ where: { userId } }),
  ]);
  const steps = [
    { key: "account", label: "Add an account", hint: "A bank, wallet or card, with its opening balance", href: "/accounts", done: accounts > 0 },
    { key: "income", label: "Record your income", hint: "Split it across your envelopes", href: "/allocate", done: incomes > 0 },
    { key: "bills", label: "Add a bill or import a statement", hint: "So reminders and insights have something to show", href: "/bills", done: bills + imported > 0 },
  ];
  const show = !!user && !user.isGuest && !user.onboardingDismissedAt && steps.some((s) => !s.done);
  return { show, steps };
}

export async function dismissOnboarding(userId: string, now: Date) {
  await prisma.user.update({ where: { id: userId }, data: { onboardingDismissedAt: now } });
}
