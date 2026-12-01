import { describe, expect, it } from 'vitest';
import { nextOverrides, standardRolePermissions } from './roles';

describe('editable standard roles', () => {
  it('turning on an extra right for Basic stores only that deviation', () => {
    expect(nextOverrides('basic', null, 'blocks', true)).toEqual({ blocks: true });
    expect(standardRolePermissions('basic', { blocks: true })['blocks']).toBe(true);
  });
  it('turning a right off for Advanced is allowed', () => {
    expect(standardRolePermissions('advanced', nextOverrides('advanced', null, 'translate', false))['translate']).toBe(false);
  });
  it('setting a right back to the standard value clears the deviation', () => {
    expect(nextOverrides('basic', { blocks: true }, 'blocks', false)).toBeNull();
  });
  it('exclusive rights can never be granted through a standard role', () => {
    expect(nextOverrides('basic', null, 'users', true)).toBeNull();
    expect(nextOverrides('basic', null, 'buttonColors', true)).toBeNull();
    expect(standardRolePermissions('basic', { users: true, restore: true } as Record<string, boolean>)).toMatchObject({ users: false, restore: false });
  });
});
