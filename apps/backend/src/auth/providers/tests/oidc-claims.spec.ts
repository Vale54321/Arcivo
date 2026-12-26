import { toExternalIdentity } from '../oidc/oidc-claims';

const claims = { iss: 'https://id.example.com', sub: '42' };

describe(toExternalIdentity.name, () => {
  it('reads the profile', () => {
    expect(
      toExternalIdentity(
        {
          ...claims,
          email: 'ada@example.com',
          name: ' Ada Lovelace ',
          picture: 'https://id.example.com/ada.png',
        },
        '',
      ),
    ).toEqual({
      issuer: claims.iss,
      subject: claims.sub,
      email: 'ada@example.com',
      displayName: 'Ada Lovelace',
      pictureUrl: 'https://id.example.com/ada.png',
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
    undefined,
    null,
    7,
    '',
    '/ada.png',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    `https://id.example.com/${'x'.repeat(2048)}`,
  ])('ignores the unusable picture %p', (picture) => {
    expect(toExternalIdentity({ ...claims, picture }, '').pictureUrl).toBeNull();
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
