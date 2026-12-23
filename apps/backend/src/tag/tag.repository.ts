import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { Database, NewTag, TagUpdate } from 'database/database.types';

export type TagWithCount = NonNullable<Awaited<ReturnType<TagRepository['findByIdForOwner']>>>;

@Injectable()
export class TagRepository {
  constructor(@Inject(Kysely) private readonly db: Kysely<Database>) {}

  async findAll(ownerId: string) {
    return await this.selectForOwner(ownerId)
      .orderBy((eb) => eb.fn('lower', ['tags.name']))
      .execute();
  }

  async findByIdForOwner(id: string, ownerId: string) {
    return await this.selectForOwner(ownerId).where('tags.id', '=', id).executeTakeFirst();
  }

  async countForOwner(ids: string[], ownerId: string): Promise<number> {
    if (ids.length === 0) return 0;
    const { count } = await this.db
      .selectFrom('tags')
      .select((eb) => eb.fn.countAll().as('count'))
      .where('ownerId', '=', ownerId)
      .where('id', 'in', ids)
      .executeTakeFirstOrThrow();
    return Number(count);
  }

  async create(data: NewTag): Promise<string> {
    const { id } = await this.db
      .insertInto('tags')
      .values(data)
      .returning('id')
      .executeTakeFirstOrThrow();
    return id;
  }

  async updateForOwner(id: string, ownerId: string, data: TagUpdate): Promise<boolean> {
    const result = await this.db
      .updateTable('tags')
      .set(data)
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  /** Also removes the tag from all documents. */
  async deleteForOwner(id: string, ownerId: string): Promise<boolean> {
    const result = await this.db
      .deleteFrom('tags')
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .executeTakeFirst();
    return result.numDeletedRows > 0n;
  }

  private selectForOwner(ownerId: string) {
    return this.db
      .selectFrom('tags')
      .select(['tags.id', 'tags.name', 'tags.color', 'tags.description'])
      .select((eb) =>
        eb
          .selectFrom('documentTags')
          .innerJoin('documents', 'documents.id', 'documentTags.documentId')
          .whereRef('documentTags.tagId', '=', 'tags.id')
          .where('documents.deletedAt', 'is', null)
          .select((count) => count.fn.countAll().as('count'))
          .as('documentCount'),
      )
      .where('tags.ownerId', '=', ownerId);
  }
}
