import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { Database, FolderUpdate, NewFolder } from 'database/database.types';

export type FolderWithCount = Awaited<ReturnType<FolderRepository['findAll']>>[number];

@Injectable()
export class FolderRepository {
  constructor(@Inject(Kysely) private readonly db: Kysely<Database>) {}

  async findAll(ownerId: string) {
    return await this.db
      .selectFrom('folders')
      .select(['folders.id', 'folders.parentId', 'folders.name', 'folders.color', 'folders.pinned'])
      .select((eb) =>
        eb
          .selectFrom('documents')
          .whereRef('documents.folderId', '=', 'folders.id')
          .where('documents.deletedAt', 'is', null)
          .select((count) => count.fn.countAll().as('count'))
          .as('documentCount'),
      )
      .where('folders.ownerId', '=', ownerId)
      .orderBy('folders.pinned', 'desc')
      .orderBy((eb) => eb.fn('lower', ['folders.name']))
      .execute();
  }

  async existsForOwner(id: string, ownerId: string): Promise<boolean> {
    const folder = await this.db
      .selectFrom('folders')
      .select('id')
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .executeTakeFirst();
    return folder !== undefined;
  }

  async create(data: NewFolder): Promise<string> {
    const { id } = await this.db
      .insertInto('folders')
      .values(data)
      .returning('id')
      .executeTakeFirstOrThrow();
    return id;
  }

  async updateForOwner(id: string, ownerId: string, data: FolderUpdate): Promise<boolean> {
    const result = await this.db
      .updateTable('folders')
      .set(data)
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  /** The database also deletes the folders in it, and takes all their documents out. */
  async deleteForOwner(id: string, ownerId: string): Promise<boolean> {
    const result = await this.db
      .deleteFrom('folders')
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .executeTakeFirst();
    return result.numDeletedRows > 0n;
  }
}
