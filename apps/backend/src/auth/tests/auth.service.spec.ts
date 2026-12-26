import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { UserResponse } from '@arcivo/api-contracts';
import { SettingsService } from 'settings/settings.service';
import { UserService } from 'user/user.service';
import { AuthService } from '../auth.service';
import { IdentityService } from '../identities/identity.service';
import {
  LoginRateLimiterService,
  TooManyLoginAttemptsException,
} from '../login-rate-limiter.service';
import { AuthProviderRegistry } from '../providers/auth-provider.registry';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));
jest.mock('openid-client', () => ({}));

describe(AuthService.name, () => {
  const user: UserResponse = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@example.com',
    displayName: 'Admin',
    isAdmin: true,
    hasPassword: true,
    identityProviders: [],
    pictureUrl: null,
    adminManagedBy: null,
    createdAt: '2026-08-03T00:00:00.000Z',
    updatedAt: '2026-08-03T00:00:00.000Z',
  };
  const credentials = { email: user.email, password: 'correct horse battery staple' };
  const clientIp = '203.0.113.7';
  const attempt = { keys: ['account', 'client'] };

  const signAsync = jest.fn();
  const findByEmailForAuthentication = jest.fn();
  const findById = jest.fn();
  const logIn = jest.fn();
  const getConfig = jest.fn();
  const reserve = jest.fn();
  const succeed = jest.fn();
  const cancel = jest.fn();
  const first = { id: 'password', authenticate: jest.fn() };
  const second = { id: 'ldap', authenticate: jest.fn() };
  let service: AuthService;

  beforeEach(() => {
    jest.resetAllMocks();
    signAsync.mockResolvedValue('signed.jwt.token');
    findById.mockResolvedValue(user);
    reserve.mockResolvedValue(attempt);
    first.authenticate.mockResolvedValue(null);
    second.authenticate.mockResolvedValue(null);
    service = new AuthService(
      { signAsync } as unknown as JwtService,
      { findByEmailForAuthentication, findById } as unknown as UserService,
      { enabledCredentialsProviders: () => [first, second] } as unknown as AuthProviderRegistry,
      { logIn } as unknown as IdentityService,
      { get: getConfig } as unknown as ConfigService,
      { get: () => '15m' } as unknown as SettingsService,
      { reserve, succeed, cancel } as unknown as LoginRateLimiterService,
    );
  });

  it('issues a token with the user identity and authorization claims', async () => {
    await expect(service.issueAccessToken(user)).resolves.toEqual({
      accessToken: 'signed.jwt.token',
    });

    expect(signAsync).toHaveBeenCalledWith(
      { sub: user.id, email: user.email, isAdmin: true },
      { expiresIn: '15m' },
    );
  });

  it('returns the user that a provider recognizes', async () => {
    first.authenticate.mockResolvedValue({ kind: 'user', userId: user.id });

    await expect(service.login(credentials, clientIp)).resolves.toBe(user);

    expect(reserve).toHaveBeenCalledWith(user.email, clientIp);
    expect(succeed).toHaveBeenCalledWith(attempt);
    expect(second.authenticate).not.toHaveBeenCalled();
  });

  it('asks the next provider, which may return an external account', async () => {
    const identity = { issuer: 'ldap://example', subject: 'uid=ada' };
    second.authenticate.mockResolvedValue({ kind: 'external', identity });
    logIn.mockResolvedValue(user);

    await expect(service.login(credentials, clientIp)).resolves.toBe(user);
    expect(logIn).toHaveBeenCalledWith(second, identity);
  });

  it('keeps a failed login counted', async () => {
    await expect(service.login(credentials, clientIp)).rejects.toThrow('Invalid email or password');

    expect(succeed).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('does not count an attempt that failed because of a server error', async () => {
    first.authenticate.mockRejectedValue(new Error('database unavailable'));

    await expect(service.login(credentials, clientIp)).rejects.toThrow('database unavailable');

    expect(cancel).toHaveBeenCalledWith(attempt);
  });

  it('does not check the password once the limit is reached', async () => {
    reserve.mockRejectedValue(new TooManyLoginAttemptsException(60));

    await expect(service.login(credentials, clientIp)).rejects.toBeInstanceOf(
      TooManyLoginAttemptsException,
    );

    expect(first.authenticate).not.toHaveBeenCalled();
  });

  it.each([
    [true, 'development', true],
    [false, 'development', false],
    // Never in production.
    [true, 'production', false],
  ])('auto-auth enabled: %s, environment: %s', async (enabled, environment, allowed) => {
    getConfig.mockImplementation((key: string) =>
      key === 'ARCIVO_DEV_AUTO_AUTH_DEFAULT_ADMIN' ? enabled : environment,
    );
    findByEmailForAuthentication.mockResolvedValue({ id: user.id, isAdmin: true });

    const result = service.findDefaultAdminForDevelopment();
    if (allowed) await expect(result).resolves.toBe(user);
    else await expect(result).rejects.toThrow();
  });
});
