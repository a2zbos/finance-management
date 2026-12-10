import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isAllowed } from "@/lib/allowlist";
import { upsertUser } from "@/domain/users";

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt" },
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    signIn({ user }) {
      return isAllowed(user.email) ? true : "/not-invited";
    },
    async jwt({ token, user }) {
      if (user?.email) {
        const u = await upsertUser({ email: user.email, name: user.name });
        token.uid = u.id;
      }
      return token;
    },
    session({ session, token }) {
      if (typeof token.uid === "string") session.user.id = token.uid;
      return session;
    },
  },
});
