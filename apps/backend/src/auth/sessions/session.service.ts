import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { SettingsService } from 'settings/settings.service';
import { SessionRepository } from './session.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Session {
  token: string;
  expiresAt: Date;
}

/**
 * Keeps users logged in. Access tokens are only valid for minutes and cannot be
 * revoked. The session token stays in a cookie that scripts cannot read, gets
 * new access tokens, and ends when the user logs out or does not use Arcivo for
 * a while.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly repository: SessionRepository,
    private readonly settings: SettingsService,
  ) {}

  async start(userId: string, now = new Date()): Promise<Session> {
    await this.repository.deleteExpired(now);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = this.expiry(now);
    await this.repository.create({ userId, tokenHash: hash(token), expiresAt });
    return { token, expiresAt };
  }

  /** Returns null if the session has ended. */
  async resume(
    token: string,
    now = new Date(),
  ): Promise<{ userId: string; session: Session } | null> {
    const expiresAt = this.expiry(now);
    const userId = await this.repository.extend(hash(token), now, expiresAt);
    return userId ? { userId, session: { token, expiresAt } } : null;
  }

  async end(token: string): Promise<void> {
    await this.repository.delete(hash(token));
  }

  async endAllForUser(userId: string): Promise<void> {
    await this.repository.deleteForUser(userId);
  }

  private expiry(now: Date): Date {
    return new Date(now.getTime() + this.settings.get('auth.sessionDays') * DAY_MS);
  }
}

/** The database only contains hashes, so a leaked dump contains no valid session. */
function hash(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}
