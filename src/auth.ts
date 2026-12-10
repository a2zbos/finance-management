import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { isAllowed } from "@/lib/allowlist";
import { verifyPassword } from "@/domain/users";

const Login = z.object({ email: z.string().email(), password: z.string().min(1) });

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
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
