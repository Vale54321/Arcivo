import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UserCredentialsEntity, UserEntity } from 'database/database.types';
import { PasswordService } from 'user/password.service';
import { UserService } from 'user/user.service';
import { AuthService } from '../auth.service';
import {
  LoginRateLimiterService,
  TooManyLoginAttemptsException,
} from '../login-rate-limiter.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

describe(AuthService.name, () => {
  const user: UserEntity = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@example.com',
    displayName: 'Admin',
    isAdmin: true,
    createdAt: new Date('2026-08-03T00:00:00.000Z'),
    updatedAt: new Date('2026-08-03T00:00:00.000Z'),
  };

  const credentials: UserCredentialsEntity = {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    isAdmin: user.isAdmin,
    passwordHash: 'argon2id-password-hash',
  };

  const clientIp = '203.0.113.7';
  const attempt = { keys: ['account', 'client'] };

  let signAsync: jest.Mock;
  let findByEmailForAuthentication: jest.MockedFunction<
    UserService['findByEmailForAuthentication']
  >;
  let verify: jest.MockedFunction<PasswordService['verify']>;
  let getConfig: jest.Mock;
  let reserve: jest.Mock;
  let succeed: jest.Mock;
  let cancel: jest.Mock;
  let service: AuthService;

  beforeEach(() => {
    signAsync = jest.fn().mockResolvedValue('signed.jwt.token');
    findByEmailForAuthentication = jest.fn();
    verify = jest.fn();
    getConfig = jest.fn();
    reserve = jest.fn().mockResolvedValue(attempt);
    succeed = jest.fn();
    cancel = jest.fn();
    service = new AuthService(
      { signAsync } as unknown as JwtService,
      { findByEmailForAuthentication } as unknown as UserService,
      { verify } as unknown as PasswordService,
      { get: getConfig } as unknown as ConfigService,
      { reserve, succeed, cancel } as unknown as LoginRateLimiterService,
    );
  });

  it('issues a token with the user identity and authorization claims', async () => {
    await expect(service.issueAccessToken(user)).resolves.toEqual({
      accessToken: 'signed.jwt.token',
    });

    expect(signAsync).toHaveBeenCalledWith({
      sub: user.id,
      email: user.email,
      isAdmin: true,
    });
  });

  it('authenticates valid credentials and returns an access token', async () => {
    findByEmailForAuthentication.mockResolvedValue(credentials);
    verify.mockResolvedValue(true);

    await expect(
      service.login({ email: user.email, password: 'correct horse battery staple' }, clientIp),
    ).resolves.toEqual({ accessToken: 'signed.jwt.token' });

    expect(reserve).toHaveBeenCalledWith(user.email, clientIp);
    expect(succeed).toHaveBeenCalledWith(attempt);
    expect(verify).toHaveBeenCalledWith(credentials.passwordHash, 'correct horse battery staple');
  });

  it('rejects unknown users after a dummy password verification', async () => {
    findByEmailForAuthentication.mockResolvedValue(undefined);
    verify.mockResolvedValue(true);

    await expect(
      service.login({ email: user.email, password: 'correct horse battery staple' }, clientIp),
    ).rejects.toThrow('Invalid email or password');

    expect(verify).toHaveBeenCalledWith(
      expect.stringMatching(/^\$argon2id\$/),
      'correct horse battery staple',
    );
  });

  it('keeps a failed login counted', async () => {
    findByEmailForAuthentication.mockResolvedValue(credentials);
    verify.mockResolvedValue(false);

    await expect(
      service.login({ email: user.email, password: 'wrong password' }, clientIp),
    ).rejects.toThrow('Invalid email or password');

    expect(succeed).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('does not count an attempt that failed because of a server error', async () => {
    findByEmailForAuthentication.mockRejectedValue(new Error('database unavailable'));

    await expect(
      service.login({ email: user.email, password: 'some password' }, clientIp),
    ).rejects.toThrow('database unavailable');

    expect(cancel).toHaveBeenCalledWith(attempt);
  });

  it('does not check the password once the limit is reached', async () => {
    reserve.mockRejectedValue(new TooManyLoginAttemptsException(60));

    await expect(
      service.login({ email: user.email, password: 'some password' }, clientIp),
    ).rejects.toBeInstanceOf(TooManyLoginAttemptsException);

    expect(findByEmailForAuthentication).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });

  it('issues a token for the default administrator only when development auto-auth is enabled', async () => {
    getConfig.mockImplementation((key: string) =>
      key === 'DEV_AUTO_AUTH_DEFAULT_ADMIN' ? true : 'development',
    );
    findByEmailForAuthentication.mockResolvedValue(credentials);

    await expect(service.loginAsDefaultAdminForDevelopment()).resolves.toEqual({
      accessToken: 'signed.jwt.token',
    });
  });

  it('never enables development auto-auth in production', async () => {
    getConfig.mockImplementation((key: string) =>
      key === 'DEV_AUTO_AUTH_DEFAULT_ADMIN' ? true : 'production',
    );

    await expect(service.loginAsDefaultAdminForDevelopment()).rejects.toThrow();
  });
});
