import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFERO_SUPERADMINS } from './setup-policy';
import { PreviewAccess } from './PreviewAccess';

describe('Defero central access', () => {
  it('excludes every Defero superadmin from the "Zonder 2FA" count reported to the master', () => {
    const sql = readFileSync('drizzle/migrations/0021_exclude_defero_from_no_2fa_count.sql', 'utf8');
    for (const email of DEFERO_SUPERADMINS) expect(sql).toContain(`'${email}'`);
  });
  it('no longer shows a floating CMS button over websites', () => {
    expect(PreviewAccess()).toBeNull();
  });
});
