import { Inject, Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import type {
  DocumentProcessing,
  DocumentTaskStatus,
  DocumentTaskType,
} from '@arcivo/api-contracts';
import { Database, DocumentTaskEntity } from 'database/database.types';
import { selectProcessing } from 'document/document.columns';

export type DocumentTaskKey = Pick<DocumentTaskEntity, 'documentId' | 'type'>;
export type UnfinishedTask = DocumentTaskKey & Pick<DocumentTaskEntity, 'status' | 'updatedAt'>;

@Injectable()
export class DocumentTaskRepository {
  constructor(@Inject(Kysely) private readonly db: Kysely<Database>) {}

  /** Starts the history of the step from the beginning if it ran before. */
  async markQueued({ documentId, type }: DocumentTaskKey): Promise<void> {
    await this.db
      .insertInto('documentTasks')
      .values({ documentId, type, status: 'queued', error: null })
      .onConflict((conflict) =>
        conflict.columns(['documentId', 'type']).doUpdateSet({
          status: 'queued',
          attempts: 0,
          error: null,
          createdAt: sql`now()`,
          updatedAt: sql`now()`,
        }),
      )
      .execute();
  }

  async markActive(key: DocumentTaskKey, attempts: number): Promise<void> {
    await this.set(key, { status: 'active', attempts });
  }

  async markCompleted(key: DocumentTaskKey): Promise<void> {
    await this.set(key, { status: 'completed', error: null });
  }

  /** The step runs again by itself. */
  async markWaitingForRetry(key: DocumentTaskKey, error: string): Promise<void> {
    await this.set(key, { status: 'queued', error });
  }

  async markFailed(key: DocumentTaskKey, error: string): Promise<void> {
    await this.set(key, { status: 'failed', error });
  }

  /** Only fails the task if nothing has happened to it since it was read. */
  async markInterrupted(task: UnfinishedTask, error: string): Promise<boolean> {
    const result = await this.db
      .updateTable('documentTasks')
      .set({ status: 'failed', error, updatedAt: sql`now()` })
      .where('documentId', '=', task.documentId)
      .where('type', '=', task.type)
      .where('status', '=', 'active')
      // JavaScript dates have no microseconds.
      .where(sql`date_trunc('milliseconds', updated_at)`, '=', task.updatedAt)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  /** Marks the failed steps of a document as queued again and returns them. */
  async requeueFailedForOwner(documentId: string, ownerId: string): Promise<DocumentTaskType[]> {
    const tasks = await this.db
      .updateTable('documentTasks')
      .set({ status: 'queued', attempts: 0, error: null, updatedAt: sql`now()` })
      .where('documentId', '=', documentId)
      .where('status', '=', 'failed')
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('documents')
            .select('documents.id')
            .where('documents.id', '=', documentId)
            .where('documents.ownerId', '=', ownerId)
            .where('documents.deletedAt', 'is', null),
        ),
      )
      .returning('type')
      .execute();
    return tasks.map(({ type }) => type);
  }

  /** The steps that are not completed, failed ones first. */
  async findUnfinishedForOwner(ownerId: string, limit: number) {
    return await this.db
      .selectFrom('documentTasks')
      .innerJoin('documents', 'documents.id', 'documentTasks.documentId')
      .select([
        'documentTasks.documentId',
        'documentTasks.type',
        'documentTasks.status',
        'documentTasks.attempts',
        'documentTasks.createdAt',
        'documentTasks.updatedAt',
      ])
      .select((eb) => eb.fn.coalesce('documents.title', 'documents.name').as('documentName'))
      .where('documents.ownerId', '=', ownerId)
      .where('documents.deletedAt', 'is', null)
      .where('documentTasks.status', '!=', 'completed')
      .orderBy(sql`document_tasks.status = 'failed'`, 'desc')
      .orderBy('documentTasks.updatedAt')
      .limit(limit)
      .execute();
  }

  async findProcessing(
    documentId: string,
  ): Promise<(DocumentProcessing & { ownerId: string }) | undefined> {
    return await this.db
      .selectFrom('documents')
      .select('documents.ownerId')
      .select(selectProcessing)
      .where('documents.id', '=', documentId)
      .executeTakeFirst();
  }

  /** Waiting and running steps of all users that have not changed since the given time. */
  async findUnchangedSince(before: Date): Promise<UnfinishedTask[]> {
    return await this.db
      .selectFrom('documentTasks')
      .select(['documentId', 'type', 'status', 'updatedAt'])
      .where('status', 'in', ['queued', 'active'])
      .where('updatedAt', '<', before)
      .orderBy('updatedAt')
      .execute();
  }

  /**
   * Adds the first step for documents that have none, for example because the
   * backend stopped during the upload. Returns the number of these documents.
   */
  async addMissingConversions(before: Date): Promise<number> {
    const result = await this.db
      .insertInto('documentTasks')
      .columns(['documentId', 'type', 'status', 'createdAt', 'updatedAt'])
      .expression((eb) =>
        eb
          .selectFrom('documents')
          .select([
            'documents.id',
            sql<DocumentTaskType>`'conversion'`.as('type'),
            sql<DocumentTaskStatus>`'queued'`.as('status'),
            'documents.createdAt',
            'documents.createdAt as updatedAt',
          ])
          .where('documents.hasThumbnail', '=', false)
          .where('documents.createdAt', '<', before)
          .where((where) =>
            where.not(
              where.exists(
                where
                  .selectFrom('documentTasks as task')
                  .select('task.type')
                  .whereRef('task.documentId', '=', 'documents.id'),
              ),
            ),
          ),
      )
      .onConflict((conflict) => conflict.doNothing())
      .executeTakeFirst();
    return Number(result.numInsertedOrUpdatedRows ?? 0);
  }

  private async set(
    { documentId, type }: DocumentTaskKey,
    values: { status: DocumentTaskStatus; attempts?: number; error?: string | null },
  ): Promise<void> {
    await this.db
      .updateTable('documentTasks')
      .set({ ...values, updatedAt: sql`now()` })
      .where('documentId', '=', documentId)
      .where('type', '=', type)
      .execute();
  }
}
