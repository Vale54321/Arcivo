import { toExternalIdentity } from '../oidc/oidc-claims';

const claims = { iss: 'https://id.example.com', sub: '42' };

describe(toExternalIdentity.name, () => {
  it('reads the profile', () => {
    expect(
      toExternalIdentity({ ...claims, email: 'ada@example.com', name: ' Ada Lovelace ' }, ''),
    ).toEqual({
      issuer: claims.iss,
      subject: claims.sub,
      email: 'ada@example.com',
      displayName: 'Ada Lovelace',
    });
  });

  it('copes with missing and unusable claims', () => {
    expect(
      toExternalIdentity({ ...claims, email: 'no address', name: '', nickname: 'ada' }, ''),
    ).toMatchObject({ email: null, displayName: 'ada' });
    expect(toExternalIdentity({ ...claims, name: 7 }, '')).toMatchObject({ displayName: null });
    expect(toExternalIdentity({ ...claims, name: 'x'.repeat(200) }, '').displayName).toHaveLength(
      100,
    );
  });

  it.each([
    [['users', 'admins'], true],
    ['admins', true],
    [['users'], false],
    [[], false],
    // Unknown, so the role stays as it is.
    [undefined, undefined],
    [null, undefined],
    // Only the whole name counts.
    ['no-admins', false],
  ])('derives the role from the groups %p', (groups, isAdmin) => {
    expect(toExternalIdentity({ ...claims, groups }, 'admins').isAdmin).toBe(isAdmin);
  });

  it('does not decide about the role without an admin group', () => {
    expect(toExternalIdentity({ ...claims, groups: ['admins'] }, '')).not.toHaveProperty('isAdmin');
  });
});
