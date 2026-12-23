import { Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { readCookie } from 'common/http/cookies';
import { SettingsService } from 'settings/settings.service';
import type { Session } from './sessions/session.service';

const SESSION_COOKIE = 'arcivo_session';
const LOGIN_COOKIE = 'arcivo_login';
const COOKIE_PATH = '/api/v1/auth';

@Injectable()
export class AuthCookiesService {
  constructor(private readonly settings: SettingsService) {}

  readSession(request: Request): string | undefined {
    return readCookie(request, SESSION_COOKIE);
  }

  setSession(request: Request, response: Response, { token, expiresAt }: Session): void {
    response.cookie(SESSION_COOKIE, token, {
      ...this.options(request),
      // Only requests from Arcivo itself can use the session.
      sameSite: 'strict',
      expires: expiresAt,
    });
  }

  clearSession(request: Request, response: Response): void {
    response.clearCookie(SESSION_COOKIE, { ...this.options(request), sameSite: 'strict' });
  }

  readLogin(request: Request): string | undefined {
    return readCookie(request, LOGIN_COOKIE);
  }

  setLogin(request: Request, response: Response, value: string, maxAge: number): void {
    response.cookie(LOGIN_COOKIE, value, {
      ...this.options(request),
      // Not "strict", because the identity provider sends the browser back.
      sameSite: 'lax',
      maxAge,
    });
  }

  clearLogin(request: Request, response: Response): void {
    response.clearCookie(LOGIN_COOKIE, { ...this.options(request), sameSite: 'lax' });
  }

  private options(request: Request): CookieOptions {
    return { httpOnly: true, path: COOKIE_PATH, secure: this.isSecure(request) };
  }

  /**
   * A proxy that is not trusted hides that the browser uses https. The public
   * URL then tells, but only for its own address: the browser would drop secure
   * cookies if somebody opens Arcivo with http in the local network.
   */
  private isSecure(request: Request): boolean {
    if (request.secure) return true;
    const publicUrl = this.settings.get('general.publicUrl');
    return publicUrl.startsWith('https:') && new URL(publicUrl).host === request.headers.host;
  }
}
