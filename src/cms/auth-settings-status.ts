// Interprets the public auth settings (`/auth/v1/settings`) for the Domein & beveiliging check.
export type AuthSettingsStatus = { emailLogin: boolean | null; signupDisabled: boolean | null };

export function authSettingsStatus(json: unknown): AuthSettingsStatus {
  if (!json || typeof json !== 'object') return { emailLogin: null, signupDisabled: null };
  const j = json as { disable_signup?: unknown; external?: { email?: unknown } };
  return {
    emailLogin: typeof j.external?.email === 'boolean' ? j.external.email : null,
    signupDisabled: typeof j.disable_signup === 'boolean' ? j.disable_signup : null,
  };
}
