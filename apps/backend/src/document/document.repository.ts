import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type {
  DocumentCustomField,
  DocumentProcessing,
  DocumentTagResponse,
} from '@arcivo/api-contracts';
import { Database, DocumentEntity, NewDocument, DocumentUpdate } from 'database/database.types';
import { selectProcessing, selectTags, SUMMARY_COLUMNS } from './document.columns';

export type CreateDocumentDto = Omit<NewDocument, 'checksum'> & {
  checksum: string;
};

export type DocumentWithTags = DocumentEntity &
  DocumentProcessing & { tags: DocumentTagResponse[] };

export interface DocumentMetadataUpdate {
  title?: string | null;
  documentDate?: string | null;
  notes?: string | null;
  customFields?: DocumentCustomField[];
  tagIds?: string[];
}

type DeleteFiles = (document: Pick<DocumentEntity, 'id' | 'extension'>) => Promise<void>;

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

  /**
   * For jobs that have just written a file. Waits for a permanent deletion that
   * is still running, because it may have looked for the file too early.
   */
  async existsAfterPendingDeletion(id: string): Promise<boolean> {
    const document = await this.db
      .selectFrom('documents')
      .select('id')
      .where('id', '=', id)
      .forKeyShare()
      .executeTakeFirst();
    return document !== undefined;
  }

  async deleteById(id: string): Promise<void> {
    await this.db.deleteFrom('documents').where('id', '=', id).execute();
  }

  async findByIdForOwner(id: string, ownerId: string) {
    return await this.db
      .selectFrom('documents')
      .selectAll()
      .select(selectTags)
      .select(selectProcessing)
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
      .select(SUMMARY_COLUMNS)
      .select(selectTags)
      .select(selectProcessing)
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

  /** Returns false if the document does not exist, is in the trash or belongs to someone else. */
  async updateMetadataForOwner(
    id: string,
    ownerId: string,
    { tagIds, customFields, ...fields }: DocumentMetadataUpdate,
  ): Promise<boolean> {
    return await this.db.transaction().execute(async (trx) => {
      const document = await trx
        .selectFrom('documents')
        .select('id')
        .where('id', '=', id)
        .where('ownerId', '=', ownerId)
        .where('deletedAt', 'is', null)
        .forUpdate()
        .executeTakeFirst();
      if (!document) return false;

      const update: DocumentUpdate = {
        ...fields,
        ...(customFields && { customFields: JSON.stringify(customFields) }),
      };
      if (Object.keys(update).length > 0) {
        await trx.updateTable('documents').set(update).where('id', '=', id).execute();
      }

      if (tagIds) {
        await trx.deleteFrom('documentTags').where('documentId', '=', id).execute();
        if (tagIds.length > 0) {
          await trx
            .insertInto('documentTags')
            .columns(['documentId', 'tagId'])
            .expression((eb) =>
              eb
                .selectFrom('tags')
                .select([eb.val(id).$castTo<string>().as('documentId'), 'tags.id as tagId'])
                .where('tags.ownerId', '=', ownerId)
                .where('tags.id', 'in', tagIds),
            )
            .execute();
        }
      }
      return true;
    });
  }

  /**
   * Keeps the tags that the document already has. Returns the added ones, or
   * undefined if the document does not exist, is in the trash or belongs to
   * someone else.
   */
  async addTagsForOwner(
    id: string,
    ownerId: string,
    tagIds: string[],
  ): Promise<string[] | undefined> {
    return await this.db.transaction().execute(async (trx) => {
      const document = await trx
        .selectFrom('documents')
        .select('id')
        .where('id', '=', id)
        .where('ownerId', '=', ownerId)
        .where('deletedAt', 'is', null)
        .forUpdate()
        .executeTakeFirst();
      if (!document) return undefined;

      const added = await trx
        .insertInto('documentTags')
        .columns(['documentId', 'tagId'])
        .expression((eb) =>
          eb
            .selectFrom('tags')
            .select([eb.val(id).$castTo<string>().as('documentId'), 'tags.id as tagId'])
            .where('tags.ownerId', '=', ownerId)
            .where('tags.id', 'in', tagIds),
        )
        .onConflict((conflict) => conflict.doNothing())
        .returning('tagId')
        .execute();
      return added.map(({ tagId }) => tagId);
    });
  }

  async findTrashed(ownerId: string) {
    return await this.db
      .selectFrom('documents')
      .select(SUMMARY_COLUMNS)
      .select(selectTags)
      .select(selectProcessing)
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

  /**
   * Only deletes documents that are in the trash. If `deleteFiles` fails, the
   * document stays there, so that the deletion can be repeated.
   */
  async deleteTrashedForOwner(id: string, ownerId: string, deleteFiles: DeleteFiles) {
    return await this.db.transaction().execute(async (transaction) => {
      const deleted = await transaction
        .deleteFrom('documents')
        .where('id', '=', id)
        .where('ownerId', '=', ownerId)
        .where('deletedAt', 'is not', null)
        .returning(['id', 'extension'])
        .executeTakeFirst();
      if (deleted) await deleteFiles(deleted);
      return deleted;
    });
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

  /** Like `deleteTrashedForOwner`, but for documents whose retention is over. */
  async deleteTrashedBefore(id: string, cutoff: Date, deleteFiles: DeleteFiles) {
    return await this.db.transaction().execute(async (transaction) => {
      const deleted = await transaction
        .deleteFrom('documents')
        .where('id', '=', id)
        .where('deletedAt', '<=', cutoff)
        .returning(['id', 'extension'])
        .executeTakeFirst();
      if (deleted) await deleteFiles(deleted);
      return deleted;
    });
  }
}
