import { ExpressionBuilder, sql } from 'kysely';
import type {
  DocumentProcessingState,
  DocumentTagResponse,
  DocumentTaskType,
} from '@arcivo/api-contracts';
import { Database } from 'database/database.types';

/** The columns that `toSummaryResponse` needs, together with `selectTags` and `selectProcessing`. */
export const SUMMARY_COLUMNS = [
  'documents.id',
  'documents.name',
  'documents.title',
  'documents.documentDate',
  'documents.size',
  'documents.mimeType',
  'documents.fileCreatedAt',
  'documents.createdAt',
  'documents.hasThumbnail',
  'documents.folderId',
] as const;

export const selectTags = (eb: ExpressionBuilder<Database, 'documents'>) =>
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

/**
 * Whether the processing of a document is done. Subqueries with `IN` are
 * evaluated once for the whole query instead of once for each document.
 */
export const processingState = () =>
  sql<DocumentProcessingState>`(CASE
    WHEN documents.id IN (SELECT document_id FROM document_tasks WHERE status = 'failed')
      THEN 'failed'
    WHEN NOT documents.has_thumbnail
      OR documents.id IN (SELECT document_id FROM document_tasks WHERE status IN ('queued', 'active'))
      THEN 'processing'
    ELSE 'ready'
  END)`;

export const selectProcessing = () => [
  processingState().as('processingState'),
  sql<DocumentTaskType[]>`(
    SELECT coalesce(json_agg(type ORDER BY type), '[]') FROM document_tasks
    WHERE document_tasks.document_id = documents.id AND status = 'failed'
  )`.as('failedSteps'),
];
