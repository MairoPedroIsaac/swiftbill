"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import styles from "../Auth.module.css";

export default function ConfirmEmailPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get("token") || "");
    setEmail(params.get("email") || "");
    setReady(true);
  }, []);

  const linkMissing = ready && (!token || !email);

  // A button and not automatic, because some email apps open every link to check it
  const handleConfirm = async () => {
    setIsLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/confirm-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Something went wrong. Please try again.");
        setIsLoading(false);
        return;
      }
      router.push("/auth/signin?confirmed=1");
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
      setIsLoading(false);
    }
  };

  return (
    <>
      <div className={styles.header}>
        <Link href="/" className={styles.logoLink}>
          <div className={styles.logoIcon}>S</div>
          <span className={styles.logoBrand}>SwiftBill</span>
        </Link>
        <h1 className={styles.title}>Confirm your email</h1>
        <p className={styles.subtitle}>{email ? `For ${email}` : "One last step"}</p>
      </div>

      {linkMissing ? (
        <div className={styles.error} role="alert">
          This link is incomplete. Open the link from your email again, or sign in to get a new one.
        </div>
      ) : (
        <>
          {error && <div className={styles.error} role="alert">{error}</div>}
          <button type="button" onClick={handleConfirm} disabled={isLoading || !ready} className={styles.btnSubmit}>
            {isLoading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <>
                Confirm my email
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </>
      )}

      <div className={styles.footer}>
        Already confirmed?{" "}
        <Link href="/auth/signin" className={styles.link}>Sign in</Link>
      </div>
    </>
  );
}
