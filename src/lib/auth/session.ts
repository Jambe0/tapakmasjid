import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { AccountPublic } from "@/types/amanah";
import { signSessionToken, verifySessionToken } from "@/lib/crypto/serverSecurity";
import { getRepository, toPublicAccount } from "@/lib/db/repository";

export const SESSION_COOKIE_NAME = "tapakmasjid_session";

export function attachSessionCookie(
  response: NextResponse,
  account: AccountPublic
): NextResponse {
  const token = signSessionToken({
    id: account.id,
    pseudonym: account.pseudonym,
    role: account.role,
  });

  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });

  return response;
}

export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}

export async function getAuthenticatedAccount(): Promise<AccountPublic | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    return null;
  }

  const repo = getRepository();
  const account = await repo.findAccountById(payload.sub);
  if (!account) {
    return null;
  }

  return toPublicAccount(account);
}
