"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, Mail, ArrowRight, Loader2, Eye, EyeOff } from "lucide-react";
import toast from "react-hot-toast";
import styles from "../Auth.module.css";

// Friendly messages for the error codes NextAuth adds to the URL (?error=...)
const AUTH_ERRORS: Record<string, string> = {
  OAuthAccountNotLinked:
    "This email already has a SwiftBill account with a password. Sign in with your email and password instead.",
  Callback: "We couldn't finish signing you in. Please try again in a moment.",
  OAuthCallback: "Google sign-in was cancelled or failed. Please try again.",
  OAuthSignin: "We couldn't start Google sign-in. Please try again.",
  AccessDenied: "Access was denied. Please try again with a different account.",
  SessionRequired: "Please sign in to continue.",
  Default: "Something went wrong while signing in. Please try again.",
};

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("reset") === "1") {
      toast.success("Password changed. Sign in with your new password.", { id: "pw-reset" });
      // Clean the URL so a refresh doesn't show the message again
      window.history.replaceState(null, "", "/auth/signin");
    }
    if (params.get("confirmed") === "1") {
      toast.success("Email confirmed. You can sign in now.", { id: "email-confirmed" });
      window.history.replaceState(null, "", "/auth/signin");
    }
    const code = params.get("error");
    if (code && code !== "CredentialsSignin") {
      setError(AUTH_ERRORS[code] || AUTH_ERRORS.Default);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      const result = await signIn("credentials", {
        redirect: false,
        email,
        password,
      });

      if (result?.error) {
        // The server explains the problem, for example a wrong password or an email that isn't confirmed yet
        setError(AUTH_ERRORS[result.error] || result.error);
      } else {
        toast.success("Welcome back!", { id: "signed-in" });
        router.push("/dashboard");
        router.refresh();
      }
    } catch (err) {
      setError("An unexpected error occurred");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = () => {
    setIsGoogleLoading(true);
    signIn("google", { callbackUrl: "/dashboard" });
  };

  return (
    <>
      <div className={styles.header}>
        <Link href="/" className={styles.logoLink}>
          <div className={styles.logoIcon}>S</div>
          <span className={styles.logoBrand}>SwiftBill</span>
        </Link>
        <h1 className={styles.title}>Welcome back</h1>
        <p className={styles.subtitle}>Sign in to your SwiftBill account</p>
      </div>

      {error && <div className={styles.error} role="alert">{error}</div>}

      <button
        onClick={handleGoogleSignIn}
        disabled={isGoogleLoading || isLoading}
        className={styles.btnSocial}
      >
        {isGoogleLoading ? (
          <Loader2 size={20} className="animate-spin" />
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
        )}
        Continue with Google
      </button>

      <div className={styles.divider}>
        <span>Or continue with email</span>
      </div>

      <form onSubmit={handleSubmit}>
        <div className={styles.formGroup}>
          <label className={styles.label}>Email address</label>
          <div className={styles.inputWrapper}>
            <Mail size={18} className={styles.inputIcon} />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={styles.input}
              placeholder="you@example.com"
              autoComplete="email"
            />
          </div>
        </div>

        <div className={styles.formGroup}>
          <div className={styles.labelRow}>
            <label className={styles.label}>Password</label>
            <Link href="/auth/forgot-password" className={styles.forgotLink}>
              Forgot password?
            </Link>
          </div>
          <div className={styles.inputWrapper}>
            <Lock size={18} className={styles.inputIcon} />
            <input
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={styles.input}
              placeholder="••••••••"
              style={{ paddingRight: "40px" }}
              autoComplete="current-password"
            />
            <button 
              type="button" 
              onClick={() => setShowPassword(!showPassword)}
              className={styles.eyeIconBtn}
              style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>


        <button
          type="submit"
          disabled={isLoading || isGoogleLoading}
          className={styles.btnSubmit}
        >
          {isLoading ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <>
              Sign In
              <ArrowRight size={18} />
            </>
          )}
        </button>
      </form>

      <div className={styles.footer}>
        Don't have an account?{" "}
        <Link href="/auth/signup" className={styles.link}>
          Sign up
        </Link>
      </div>
      <p className={styles.legal}>
        By continuing, you agree to our{" "}
        <Link href="/terms" className={styles.link}>Terms of Service</Link> and{" "}
        <Link href="/privacy" className={styles.link}>Privacy Policy</Link>.
      </p>
    </>
  );
}
