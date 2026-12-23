import { ExpressionBuilder, sql } from 'kysely';
import type { DocumentTagResponse } from '@arcivo/api-contracts';
import { Database } from 'database/database.types';

/** The columns that `toSummaryResponse` needs, together with `selectTags`. */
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
