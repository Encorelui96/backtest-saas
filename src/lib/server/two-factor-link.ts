import "server-only";

/**
 * The e-mail sign-in link and the 6-digit code. better-auth's code (twoFactor) only guards the password
 * sign-in: an e-mail link opens a session with the mailbox alone. For an account that turned the code on,
 * the link is closed: no link is sent, and a link sent just before the code was turned on is refused.
 * Google stays open: it relies on the Google account's own second step.
 */

/** The `error` the sign-in page shows (lib/sign-in-error). */
export const CODE_REQUIRED = "two_factor_required";

/** What the check needs from better-auth's internal adapter. */
export interface Accounts {
  findUserByEmail(email: string): Promise<{ user: object } | null>;
  findVerificationValue(identifier: string): Promise<{ value: string } | null>;
}

/** Whether the account with this address asks for a code after its password. */
export async function requiresCode(accounts: Accounts, email: string): Promise<boolean> {
  const found = await accounts.findUserByEmail(email.toLowerCase());
  return (found?.user as { twoFactorEnabled?: boolean | null } | undefined)?.twoFactorEnabled === true;
}

/** The address an e-mail sign-in link was sent to, read without using the link up; null when it is unknown or spent. */
export async function emailOfLink(accounts: Accounts, token: unknown): Promise<string | null> {
  if (typeof token !== "string" || !token) return null;
  const row = await accounts.findVerificationValue(`magic-link:${token}`);
  if (!row) return null;
  try {
    const email = (JSON.parse(row.value) as { email?: unknown }).email;
    return typeof email === "string" ? email : null;
  } catch {
    return null;
  }
}
