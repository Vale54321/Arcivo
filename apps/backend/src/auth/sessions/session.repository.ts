import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { Database } from 'database/database.types';

@Injectable()
export class SessionRepository {
  constructor(@Inject(Kysely) private readonly db: Kysely<Database>) {}

  async create(session: { userId: string; tokenHash: Buffer; expiresAt: Date }): Promise<void> {
    await this.db.insertInto('sessions').values(session).execute();
  }

  /** Extends the session if it is still valid and returns its user. */
  async extend(tokenHash: Buffer, now: Date, expiresAt: Date): Promise<string | undefined> {
    const session = await this.db
      .updateTable('sessions')
      .set({ expiresAt })
      .where('tokenHash', '=', tokenHash)
      .where('expiresAt', '>', now)
      .returning('userId')
      .executeTakeFirst();
    return session?.userId;
  }

  async delete(tokenHash: Buffer): Promise<void> {
    await this.db.deleteFrom('sessions').where('tokenHash', '=', tokenHash).execute();
  }

  async deleteForUser(userId: string): Promise<void> {
    await this.db.deleteFrom('sessions').where('userId', '=', userId).execute();
  }

  async deleteExpired(now: Date): Promise<void> {
    await this.db.deleteFrom('sessions').where('expiresAt', '<=', now).execute();
  }
}
