"use client";

import { useEffect, useState } from "react";

// Several parts of the homepage ask at the same moment: one request answers them all
let pending: Promise<boolean> | null = null;

function askServer(): Promise<boolean> {
  pending ??= fetch("/api/auth/session", { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null))
    .then((session) => Boolean(session?.user))
    .catch(() => false)
    .finally(() => {
      pending = null;
    });
  return pending;
}

// The session is checked in the browser so the homepage can be served as a
// static page. That keeps it fast and makes sure link previews (WhatsApp,
// LinkedIn, X) always find the og:image tags in the page <head>.
export function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    askServer().then((yes) => {
      if (!cancelled && yes) setSignedIn(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return signedIn;
}
