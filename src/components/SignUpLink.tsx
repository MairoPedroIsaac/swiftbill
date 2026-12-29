"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useSignedIn } from "./useSignedIn";

// Leads to sign-up, or to the dashboard for people who already have an account
export default function SignUpLink({ text, className, iconSize }: { text: string; className?: string; iconSize: number }) {
  const signedIn = useSignedIn();
  return (
    <Link href={signedIn ? "/dashboard" : "/auth/signup"} className={className}>
      {signedIn ? "Go to dashboard" : text} <ArrowRight size={iconSize} />
    </Link>
  );
}
