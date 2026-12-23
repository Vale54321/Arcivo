import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { Database, DocumentEntity, NewDocument, DocumentUpdate } from 'database/database.types';

export type CreateDocumentDto = Omit<NewDocument, 'checksum'> & {
  checksum: string;
};

@Injectable()
export class DocumentRepository {
  constructor(@Inject(Kysely) private readonly db: Kysely<Database>) {}
  async create(data: CreateDocumentDto): Promise<DocumentEntity> {
    return await this.db
      .insertInto('documents')
      .values({
        ...data,
        checksum: Buffer.from(data.checksum, 'hex'),
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async findById(id: string) {
    return await this.db
      .selectFrom('documents')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
  }

  async findByIdForOwner(id: string, ownerId: string) {
    return await this.db
      .selectFrom('documents')
      .selectAll()
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
  }

  /** Thumbnails are also shown in the trash, so this includes trashed documents. */
  async findThumbnailStateForOwner(id: string, ownerId: string) {
    return await this.db
      .selectFrom('documents')
      .select(['id', 'hasThumbnail'])
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .executeTakeFirst();
  }

  /** Includes trashed documents, because checksums are unique per owner. */
  async findByChecksum(
    ownerId: string,
    checksum: string,
  ): Promise<Pick<DocumentEntity, 'id' | 'deletedAt'> | null> {
    const checksumBuffer = Buffer.from(checksum, 'hex');

    const result = await this.db
      .selectFrom('documents')
      .select(['id', 'deletedAt'])
      .where('ownerId', '=', ownerId)
      .where('checksum', '=', checksumBuffer)
      .executeTakeFirst();

    return result ?? null;
  }

  async findAll(ownerId: string) {
    return await this.db
      .selectFrom('documents')
      .select(['id', 'name', 'size', 'mimeType', 'fileCreatedAt', 'createdAt', 'hasThumbnail'])
      .where('ownerId', '=', ownerId)
      .where('deletedAt', 'is', null)
      .orderBy('fileCreatedAt', 'desc')
      .execute();
  }

  async update(id: string, data: DocumentUpdate) {
    return await this.db
      .updateTable('documents')
      .set(data)
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirst();
  }

  async updateForOwner(id: string, ownerId: string, data: DocumentUpdate) {
    return await this.db
      .updateTable('documents')
      .set(data)
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .where('deletedAt', 'is', null)
      .returningAll()
      .executeTakeFirst();
  }

  async search(ownerId: string, query: string) {
    const term = `%${query}%`;
    return await this.db
      .selectFrom('documents')
      .select([
        'id',
        'name',
        'size',
        'mimeType',
        'fileCreatedAt',
        'createdAt',
        'hasThumbnail',
        'textContent',
      ])
      .where((eb) => eb.or([eb('name', 'ilike', term), eb('textContent', 'ilike', term)]))
      .where('ownerId', '=', ownerId)
      .where('deletedAt', 'is', null)
      .orderBy('fileCreatedAt', 'desc')
      .execute();
  }

  async findTrashed(ownerId: string) {
    return await this.db
      .selectFrom('documents')
      .select(['id', 'name', 'size', 'mimeType', 'fileCreatedAt', 'createdAt', 'hasThumbnail'])
      .select((eb) => eb.ref('deletedAt').$notNull().as('deletedAt'))
      .where('ownerId', '=', ownerId)
      .where('deletedAt', 'is not', null)
      .orderBy('deletedAt', 'desc')
      .execute();
  }

  async trashForOwner(id: string, ownerId: string): Promise<boolean> {
    const result = await this.db
      .updateTable('documents')
      .set({ deletedAt: new Date() })
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  async restoreForOwner(id: string, ownerId: string): Promise<boolean> {
    const result = await this.db
      .updateTable('documents')
      .set({ deletedAt: null })
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .where('deletedAt', 'is not', null)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  /** Only deletes documents that are in the trash. */
  async deleteTrashedForOwner(id: string, ownerId: string) {
    return await this.db
      .deleteFrom('documents')
      .where('id', '=', id)
      .where('ownerId', '=', ownerId)
      .where('deletedAt', 'is not', null)
      .returning(['id', 'extension'])
      .executeTakeFirst();
  }

  async findTrashedIdsForOwner(ownerId: string): Promise<string[]> {
    const documents = await this.db
      .selectFrom('documents')
      .select('id')
      .where('ownerId', '=', ownerId)
      .where('deletedAt', 'is not', null)
      .execute();
    return documents.map(({ id }) => id);
  }

  async findIdsTrashedBefore(cutoff: Date): Promise<string[]> {
    const documents = await this.db
      .selectFrom('documents')
      .select('id')
      .where('deletedAt', '<=', cutoff)
      .execute();
    return documents.map(({ id }) => id);
  }

  async deleteTrashedBefore(id: string, cutoff: Date) {
    return await this.db
      .deleteFrom('documents')
      .where('id', '=', id)
      .where('deletedAt', '<=', cutoff)
      .returning(['id', 'extension'])
      .executeTakeFirst();
  }
}
