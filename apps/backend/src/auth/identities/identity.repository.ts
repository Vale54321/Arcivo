import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { Database, NewUser, UserIdentityEntity } from 'database/database.types';

export interface IdentityKey {
  provider: string;
  issuer: string;
  subject: string;
}
/** What the provider says about the person. Updated at each login. */
export interface IdentityProfile {
  label: string | null;
  pictureUrl: string | null;
}
export type NewIdentity = IdentityKey & IdentityProfile & { userId: string };

@Injectable()
export class IdentityRepository {
  constructor(@Inject(Kysely) private readonly db: Kysely<Database>) {}

  async find({ provider, issuer, subject }: IdentityKey): Promise<UserIdentityEntity | undefined> {
    return await this.db
      .selectFrom('userIdentities')
      .selectAll()
      .where('provider', '=', provider)
      .where('issuer', '=', issuer)
      .where('subject', '=', subject)
      .executeTakeFirst();
  }

  async findForUser(userId: string): Promise<UserIdentityEntity[]> {
    return await this.db
      .selectFrom('userIdentities')
      .selectAll()
      .where('userId', '=', userId)
      .orderBy('createdAt', 'asc')
      .execute();
  }

  async create(identity: NewIdentity): Promise<void> {
    await this.db.insertInto('userIdentities').values(identity).execute();
  }

  /** Creates a user who can only log in with this identity. */
  async createWithUser(
    user: Pick<NewUser, 'email' | 'displayName' | 'isAdmin'>,
    identity: Omit<NewIdentity, 'userId'>,
  ): Promise<string> {
    return await this.db.transaction().execute(async (trx) => {
      const { id } = await trx
        .insertInto('users')
        .values({ ...user, passwordHash: null })
        .returning('id')
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('userIdentities')
        .values({ ...identity, userId: id, lastLoginAt: new Date() })
        .execute();
      return id;
    });
  }

  async recordLogin(id: string, { label, pictureUrl }: IdentityProfile): Promise<void> {
    await this.db
      .updateTable('userIdentities')
      .set({ lastLoginAt: new Date(), pictureUrl, ...(label && { label }) })
      .where('id', '=', id)
      .execute();
  }

  async delete(id: string, userId: string): Promise<void> {
    await this.db
      .deleteFrom('userIdentities')
      .where('id', '=', id)
      .where('userId', '=', userId)
      .execute();
  }
}
