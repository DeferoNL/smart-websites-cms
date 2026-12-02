import { describe, expect, it } from 'vitest';
import { authSettingsStatus } from './auth-settings-status';

describe('authSettingsStatus', () => {
  it('meldt e-mailinloggen uit', () => {
    expect(authSettingsStatus({ external: { email: false }, disable_signup: true })).toEqual({ emailLogin: false, signupDisabled: true });
  });
  it('meldt open zelfregistratie', () => {
    expect(authSettingsStatus({ external: { email: true }, disable_signup: false }).signupDisabled).toBe(false);
  });
  it('onbekend bij ongeldige gegevens', () => {
    expect(authSettingsStatus(null)).toEqual({ emailLogin: null, signupDisabled: null });
  });
});
