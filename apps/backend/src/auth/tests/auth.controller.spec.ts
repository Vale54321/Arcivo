import { UnauthorizedException } from '@nestjs/common';
import type { Response } from 'express';
import { AuthController } from '../auth.controller';
import { AuthService } from '../auth.service';
import { TooManyLoginAttemptsException } from '../login-rate-limiter.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

describe(AuthController.name, () => {
  const login = jest.fn();
  const setHeader = jest.fn();
  const credentials = { email: 'ada@example.com', password: 'correct horse' };
  const controller = new AuthController({ login } as unknown as AuthService);
  const attempt = () =>
    controller.login(credentials, '192.0.2.1', { setHeader } as unknown as Response);

  beforeEach(() => jest.resetAllMocks());

  it('returns only the access token', async () => {
    login.mockResolvedValue({ accessToken: 'token', passwordHash: 'secret' });

    await expect(attempt()).resolves.toEqual({ accessToken: 'token' });
    expect(login).toHaveBeenCalledWith(credentials, '192.0.2.1');
  });

  it('tells a blocked client how long to wait', async () => {
    login.mockRejectedValue(new TooManyLoginAttemptsException(90));

    await expect(attempt()).rejects.toBeInstanceOf(TooManyLoginAttemptsException);
    expect(setHeader).toHaveBeenCalledWith('Retry-After', 90);
  });

  it('does not send a wait time for wrong credentials', async () => {
    login.mockRejectedValue(new UnauthorizedException());

    await expect(attempt()).rejects.toBeInstanceOf(UnauthorizedException);
    expect(setHeader).not.toHaveBeenCalled();
  });
});
