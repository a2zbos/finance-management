import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { isAllowed } from "@/lib/allowlist";
import { verifyPassword } from "@/domain/users";
import { createDemoUser } from "@/domain/demo";

class DemoFull extends CredentialsSignin {
  code = "demo_full";
}

const Login = z.object({ email: z.string().email(), password: z.string().min(1) });

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    // "Try demo": takes no input and signs in as a brand-new guest, so there is no id or password to forge.
    Credentials({
      id: "demo",
      credentials: {},
      async authorize() {
        try {
          const g = await createDemoUser(new Date());
          return { id: g.id, email: g.email, name: g.name };
        } catch (e) {
          if (e instanceof Error && e.message === "DEMO_FULL") throw new DemoFull();
          throw e;
        }
      },
    }),
    Credentials({
      async authorize(raw) {
        const parsed = Login.safeParse(raw);
        if (!parsed.success) return null;
        const u = await verifyPassword(parsed.data.email, parsed.data.password);
        if (!u || !isAllowed(u.email)) return null;
        return { id: u.id, email: u.email, name: u.name };
      },
    }),
  ],
  session: { strategy: "jwt" },
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    session({ session, token }) {
      if (typeof token.uid === "string") session.user.id = token.uid;
      return session;
    },
  },
});
