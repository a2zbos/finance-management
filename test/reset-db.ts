import { prisma } from "@/lib/db";

/** Empties every table. Run before each DB test. Refuses if DATABASE_URL is unset. */
export async function resetDb() {
  if (!process.env.DATABASE_URL) throw new Error("TEST_DATABASE_URL not set (use the Neon dev branch)");
  await prisma.user.deleteMany(); // Consent cascades; add new tables here if they don't cascade
}
