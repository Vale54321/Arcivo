import { Inject, Injectable } from '@nestjs/common';
import { ExpressionBuilder, Kysely, sql } from 'kysely';
import type { DocumentCustomField, DocumentTagResponse } from '@arcivo/api-contracts';
import { Database, DocumentEntity, NewDocument, DocumentUpdate } from 'database/database.types';
import { containsPattern } from './utils/search-pattern';

export type CreateDocumentDto = Omit<NewDocument, 'checksum'> & {
  checksum: string;
};

export type DocumentWithTags = DocumentEntity & { tags: DocumentTagResponse[] };

export interface DocumentMetadataUpdate {
  title?: string | null;
  documentDate?: string | null;
  notes?: string | null;
  customFields?: DocumentCustomField[];
  tagIds?: string[];
}

const SUMMARY_COLUMNS = [
  'documents.id',
  'documents.name',
  'documents.title',
  'documents.documentDate',
  'documents.size',
  'documents.mimeType',
  'documents.fileCreatedAt',
  'documents.createdAt',
  'documents.hasThumbnail',
] as const;

const selectTags = (eb: ExpressionBuilder<Database, 'documents'>) =>
  sql<DocumentTagResponse[]>`(
    SELECT coalesce(
      json_agg(json_build_object('id', tags.id, 'name', tags.name, 'color', tags.color)
        ORDER BY lower(tags.name)),
      '[]'
    )
    FROM document_tags
    JOIN tags ON tags.id = document_tags.tag_id
    WHERE document_tags.document_id = ${eb.ref('documents.id')}
  )`.as('tags');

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

  async search(ownerId: string, query: string) {
    const pattern = containsPattern(query);
    return await this.db
      .selectFrom('documents')
      .select(SUMMARY_COLUMNS)
      .select(selectTags)
      .select((eb) => [
        eb
          .or([eb('documents.title', 'ilike', pattern), eb('documents.name', 'ilike', pattern)])
          .$castTo<boolean | null>()
          .as('matchesName'),
        eb('documents.textContent', 'ilike', pattern)
          .$castTo<boolean | null>()
          .as('matchesContent'),
      ])
      .where((eb) =>
        eb.or([
          eb('documents.title', 'ilike', pattern),
          eb('documents.name', 'ilike', pattern),
          eb('documents.textContent', 'ilike', pattern),
          eb('documents.notes', 'ilike', pattern),
          eb.exists(
            eb
              .selectFrom('documentTags')
              .innerJoin('tags', 'tags.id', 'documentTags.tagId')
              .whereRef('documentTags.documentId', '=', 'documents.id')
              .where('tags.name', 'ilike', pattern)
              .select('tags.id'),
          ),
          sql<boolean>`EXISTS (
            SELECT 1 FROM jsonb_array_elements(${eb.ref('documents.customFields')}) AS field
            WHERE field->>'name' ILIKE ${pattern} OR field->>'value' ILIKE ${pattern}
          )`,
        ]),
      )
      .where('ownerId', '=', ownerId)
      .where('deletedAt', 'is', null)
      .orderBy('fileCreatedAt', 'desc')
      .execute();
  }

  async findTrashed(ownerId: string) {
    return await this.db
      .selectFrom('documents')
      .select(SUMMARY_COLUMNS)
      .select(selectTags)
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
