import { ForbiddenException } from '@nestjs/common';
import { SettingsService } from 'settings/settings.service';
import { PasswordService } from 'user/password.service';
import { UserService } from 'user/user.service';
import { PasswordAuthProvider } from '../password/password.provider';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

describe(PasswordAuthProvider.name, () => {
  const credentials = { email: 'ada@example.com', password: 'correct horse battery staple' };
  const user = {
    id: '11111111-1111-4111-8111-111111111111',
    email: credentials.email,
    displayName: 'Ada',
    isAdmin: false,
    passwordHash: 'stored-hash' as string | null,
  };
  let findByEmailForAuthentication: jest.Mock;
  let verify: jest.Mock;
  let passwordLoginEnabled: boolean;
  let provider: PasswordAuthProvider;

  beforeEach(() => {
    findByEmailForAuthentication = jest.fn().mockResolvedValue(user);
    verify = jest.fn().mockResolvedValue(true);
    passwordLoginEnabled = true;
    provider = new PasswordAuthProvider(
      { findByEmailForAuthentication } as unknown as UserService,
      { verify } as unknown as PasswordService,
      { get: () => passwordLoginEnabled } as unknown as SettingsService,
    );
  });

  it('accepts the right password', async () => {
    await expect(provider.authenticate(credentials)).resolves.toEqual({
      kind: 'user',
      userId: user.id,
    });
    expect(verify).toHaveBeenCalledWith('stored-hash', credentials.password);
  });

  it('rejects a wrong password', async () => {
    verify.mockResolvedValue(false);
    await expect(provider.authenticate(credentials)).resolves.toBeNull();
  });

  it.each([
    ['unknown users', undefined],
    ['users without a password', { ...user, passwordHash: null }],
  ])('checks a dummy password for %s', async (_, found) => {
    findByEmailForAuthentication.mockResolvedValue(found);

    await expect(provider.authenticate(credentials)).resolves.toBeNull();
    expect(verify).toHaveBeenCalledWith(
      expect.stringMatching(/^\$argon2id\$/),
      credentials.password,
    );
  });

  it('only lets administrators in while password login is turned off', async () => {
    passwordLoginEnabled = false;
    await expect(provider.authenticate(credentials)).rejects.toBeInstanceOf(ForbiddenException);

    findByEmailForAuthentication.mockResolvedValue({ ...user, isAdmin: true });
    await expect(provider.authenticate(credentials)).resolves.toMatchObject({ kind: 'user' });
  });

  it('does not reveal with a wrong password that password login is turned off', async () => {
    passwordLoginEnabled = false;
    verify.mockResolvedValue(false);
    await expect(provider.authenticate(credentials)).resolves.toBeNull();
  });
});
