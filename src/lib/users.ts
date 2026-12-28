import { prisma } from "@/lib/prisma";

/**
 * Exact match that ignores upper/lower case.
 * Prisma runs this as ILIKE, where "_" and "%" are wildcards, so they must be escaped.
 * Without this, "jo_n@x.com" also finds "john@x.com", and "50% deposit" finds "50 day deposit".
 */
export function sameText(value: string) {
  return { equals: value.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
}

/** Finds an account by email in any letter case. The exact spelling wins if there are two. */
export async function findUserByEmail(email: string) {
  const typed = email.trim();
  return (
    (await prisma.user.findUnique({ where: { email: typed } })) ??
    (await prisma.user.findFirst({ where: { email: sameText(typed) }, orderBy: { id: "asc" } }))
  );
}
