import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { claimUnconfirmedAccount } from "@/lib/confirmEmail";
import { checkPassword, SIGN_IN_PROBLEMS } from "@/lib/signIn";
import { isTokenCurrent, passwordVersion } from "@/lib/sessionVersion";

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    }),
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Missing credentials");
        }

        const { user, problem } = await checkPassword(credentials.email, credentials.password).catch((error) => {
          console.error("Sign-in error:", error);
          throw new Error("Something went wrong. Please try again.");
        });

        // The sign-in page shows these words
        if (problem === "wrong" || problem === "google") {
          throw new Error("Invalid email or password");
        }
        if (problem) {
          throw new Error(SIGN_IN_PROBLEMS[problem]);
        }

        return user;
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/auth/signin",
  },
  events: {
    // Google has already checked this address, so it counts as confirmed
    async linkAccount({ user }) {
      await prisma.user
        .update({ where: { id: user.id }, data: { emailVerified: new Date() } })
        .catch((error) => console.error("Google email confirm error:", error));
    },
  },
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider === "google") {
        await claimUnconfirmedAccount(account, profile).catch((error) => console.error("Google claim error:", error));
      }
      return true;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        // Without Supabase, photos are saved as long text. That is too big for a cookie: no page would load.
        if (token.picture?.startsWith("data:")) token.picture = null;
        const saved = await prisma.user.findUnique({ where: { id: user.id }, select: { password: true } });
        token.pv = passwordVersion(saved?.password);
        return token;
      }
      // Throwing here makes NextAuth end the session and clear the cookie
      // (a database hiccup alone does not sign anyone out).
      const current = await isTokenCurrent(token.sub, token.pv).catch((error) => {
        console.error("Session check error:", error);
        return true;
      });
      if (!current) {
        throw new Error("Session ended: the password changed or the account is gone");
      }
      return token;
    },
  },
};
