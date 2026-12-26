import type { MemberId } from '../types/qentavo';

export interface PredefinedAccountSpec {
  accountId: MemberId;
  username: string;
  internalAlias: string;
}

const ALIAS_DOMAIN = 'qentavo.invalid';

export const PREDEFINED_ACCOUNTS: readonly PredefinedAccountSpec[] = [
  { accountId: 'QNT-001', username: 'Atharv', internalAlias: `atharv@${ALIAS_DOMAIN}` },
  { accountId: 'QNT-002', username: 'Salom', internalAlias: `salom@${ALIAS_DOMAIN}` },
  { accountId: 'QNT-003', username: 'Pihu', internalAlias: `pihu@${ALIAS_DOMAIN}` },
  { accountId: 'QNT-004', username: 'Ayaz', internalAlias: `ayaz@${ALIAS_DOMAIN}` },
  { accountId: 'QNT-005', username: 'Chitrarth', internalAlias: `chitrarth@${ALIAS_DOMAIN}` },
] as const;

/**
 * Resolves a login username to a non-deliverable internal auth email alias.
 * Unknown usernames map to a deterministic non-existent alias so Supabase Auth
 * returns a uniform credential error without leaking account existence.
 */
export function resolveInternalAuthAlias(usernameInput: string): {
  matched: boolean;
  alias: string;
} {
  const normalized = usernameInput.trim().toLowerCase();
  const hit = PREDEFINED_ACCOUNTS.find((a) => a.username.toLowerCase() === normalized);
  if (hit) {
    return { matched: true, alias: hit.internalAlias };
  }
  const safeSlug = normalized.replace(/[^a-z0-9]/g, '') || 'unknown';
  return { matched: false, alias: `unauthorised.${safeSlug}@${ALIAS_DOMAIN}` };
}
