import { prisma } from "@/lib/db";

export async function upsertUser(input: { email: string; name?: string | null }) {
  const email = input.email.trim().toLowerCase();
  return prisma.user.upsert({
    where: { email },
    update: { name: input.name ?? undefined },
    create: { email, name: input.name ?? null },
  });
}

export async function hasConsent(userId: string, policyVersion: string) {
  const c = await prisma.consent.findUnique({
    where: { userId_policyVersion: { userId, policyVersion } },
  });
  return c !== null;
}

export async function recordConsent(userId: string, policyVersion: string, now: Date) {
  await prisma.consent.upsert({
    where: { userId_policyVersion: { userId, policyVersion } },
    update: {},
    create: { userId, policyVersion, acceptedAt: now },
  });
}
