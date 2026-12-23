import { UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { UserService } from 'user/user.service';
import { AuthCookiesService } from '../auth-cookies.service';
import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';
import { TooManyLoginAttemptsException } from '../login-rate-limiter.service';
import { SessionService } from '../sessions/session.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));
jest.mock('openid-client', () => ({}));

describe(AuthController.name, () => {
  const login = jest.fn();
  const issueAccessToken = jest.fn();
  const startSession = jest.fn();
  const setSession = jest.fn();
  const setHeader = jest.fn();
  const request = {} as Request;
  const response = { setHeader } as unknown as Response;
  const credentials = { email: 'ada@example.com', password: 'correct horse' };
  const controller = new AuthController(
    { login, issueAccessToken } as unknown as AuthService,
    {} as UserService,
    { start: startSession } as unknown as SessionService,
    { setSession } as unknown as AuthCookiesService,
  );
  const attempt = () => controller.login(credentials, '192.0.2.1', request, response);

  beforeEach(() => jest.resetAllMocks());

  it('returns only the access token and keeps the session in a cookie', async () => {
    const session = { token: 'session-token', expiresAt: new Date() };
    login.mockResolvedValue({ id: 'ada', passwordHash: 'secret' });
    startSession.mockResolvedValue(session);
    issueAccessToken.mockResolvedValue({ accessToken: 'token' });

    await expect(attempt()).resolves.toEqual({ accessToken: 'token' });
    expect(login).toHaveBeenCalledWith(credentials, '192.0.2.1');
    expect(startSession).toHaveBeenCalledWith('ada');
    expect(setSession).toHaveBeenCalledWith(request, response, session);
  });

  it('tells a blocked client how long to wait', async () => {
    login.mockRejectedValue(new TooManyLoginAttemptsException(90));

    await expect(attempt()).rejects.toBeInstanceOf(TooManyLoginAttemptsException);
    expect(setHeader).toHaveBeenCalledWith('Retry-After', 90);
  });

  it('does not send a wait time for wrong credentials', async () => {
    login.mockRejectedValue(new UnauthorizedException());

    await expect(attempt()).rejects.toBeInstanceOf(UnauthorizedException);
    expect(startSession).not.toHaveBeenCalled();
    expect(setHeader).not.toHaveBeenCalled();
  });
});
