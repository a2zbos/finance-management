import { prisma } from "@/lib/db";
import { isAllowed } from "@/lib/allowlist";
import { checkPassword, hashPassword } from "@/lib/password";

export const MIN_PASSWORD_LENGTH = 8;

/** Throws NOT_INVITED, WEAK_PASSWORD or EMAIL_TAKEN. */
export async function registerUser(input: {
  email: string;
  name?: string | null;
  password: string;
  allowlist?: string;
}) {
  const email = input.email.trim().toLowerCase();
  if (!isAllowed(email, input.allowlist)) throw new Error("NOT_INVITED");
  if (input.password.length < MIN_PASSWORD_LENGTH) throw new Error("WEAK_PASSWORD");
  if (await prisma.user.findUnique({ where: { email } })) throw new Error("EMAIL_TAKEN");
  return prisma.user.create({
    data: { email, name: input.name ?? null, passwordHash: await hashPassword(input.password) },
  });
}

/** The user if email+password match, else null. */
export async function verifyPassword(email: string, password: string) {
  const u = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!u?.passwordHash || !(await checkPassword(password, u.passwordHash))) return null;
  return u;
}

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

/** Whether the user is a demo guest and when they were created; null if no such user (e.g. purged). */
export async function getUserStatus(userId: string) {
  return prisma.user.findUnique({ where: { id: userId }, select: { isGuest: true, createdAt: true } });
}
