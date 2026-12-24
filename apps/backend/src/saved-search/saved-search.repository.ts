import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import {
  Database,
  NewSavedSearch,
  SavedSearchEntity,
  SavedSearchUpdate,
} from 'database/database.types';

@Injectable()
export class SavedSearchRepository {
  constructor(@Inject(Kysely) private readonly db: Kysely<Database>) {}

  async findAll(ownerId: string): Promise<SavedSearchEntity[]> {
    return await this.db
      .selectFrom('savedSearches')
      .selectAll()
      .where('ownerId', '=', ownerId)
      .orderBy((eb) => eb.fn('lower', ['name']))
      .execute();
  }

  async findByIdForOwner(id: string, ownerId: string): Promise<SavedSearchEntity | undefined> {
    return await this.db
      .selectFrom('savedSearches')
      .selectAll()
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .executeTakeFirst();
  }

  async create(data: NewSavedSearch): Promise<SavedSearchEntity> {
    return await this.db
      .insertInto('savedSearches')
      .values(data)
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async updateForOwner(
    id: string,
    ownerId: string,
    data: SavedSearchUpdate,
  ): Promise<SavedSearchEntity | undefined> {
    return await this.db
      .updateTable('savedSearches')
      .set(data)
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .returningAll()
      .executeTakeFirst();
  }

  async deleteForOwner(id: string, ownerId: string): Promise<boolean> {
    const result = await this.db
      .deleteFrom('savedSearches')
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .executeTakeFirst();
    return result.numDeletedRows > 0n;
  }
}
