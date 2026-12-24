import { Inject, Injectable } from '@nestjs/common';
import { Kysely, RawBuilder, sql } from 'kysely';
import { DEFAULT_DOCUMENT_SORT, DOCUMENT_TYPES, type DocumentFilter } from '@arcivo/api-contracts';
import { Database } from 'database/database.types';
import { processingState, selectProcessing, selectTags, SUMMARY_COLUMNS } from './document.columns';
import { containsPattern } from './utils/search-pattern';

export type FilteredDocument = Awaited<
  ReturnType<DocumentFilterRepository['findSummaries']>
>[number];

export interface PageOptions {
  limit: number;
  /** The last document of the previous page. */
  cursor?: string;
  timeZone: string;
}

// The raw SQL in this file uses the column names of the database. The columns
// of an order must match an index, see the migration `2026_12_27_document_filters`.
// `id` makes the order unique, so that no document is skipped between pages.
const SORT_COLUMNS: Record<string, string[]> = {
  date: ['documents.effective_date', 'documents.created_at', 'documents.id'],
  uploaded: ['documents.created_at', 'documents.id'],
  title: ['lower(coalesce(documents.title, documents.name))', 'documents.id'],
  size: ['documents.size', 'documents.id'],
};

@Injectable()
export class DocumentFilterRepository {
  constructor(@Inject(Kysely) private readonly db: Kysely<Database>) {}

  /** The IDs of one page, in order. */
  async findPage(
    ownerId: string,
    filter: DocumentFilter,
    { limit, cursor, timeZone }: PageOptions,
  ): Promise<string[]> {
    const [column, direction] = (filter.sort ?? DEFAULT_DOCUMENT_SORT).split('-') as [
      string,
      'asc' | 'desc',
    ] satisfies string[];
    const columns = SORT_COLUMNS[column];

    let query = this.filtered(ownerId, filter, timeZone).select('documents.id').limit(limit);
    for (const name of columns) query = query.orderBy(sql.raw(name), direction);
    if (cursor) {
      const row = sql.raw(columns.join(', '));
      const comparison = sql.raw(direction === 'asc' ? '>' : '<');
      // The database looks up the values of the last document. Timestamps would
      // lose their microseconds on the way through JavaScript.
      query = query.where(
        sql<boolean>`(${row}) ${comparison} (
          SELECT ${row} FROM documents
          WHERE documents.id = ${cursor} AND documents.owner_id = ${ownerId}
        )`,
      );
    }
    return (await query.execute()).map(({ id }) => id);
  }

  /** The newest documents with the text, those with a match in the name first. */
  async findQuickMatches(ownerId: string, term: string, limit: number): Promise<string[]> {
    const pattern = containsPattern(term);
    const documents = await this.filtered(ownerId, { q: term }, 'UTC')
      .select('documents.id')
      .orderBy(
        sql`coalesce(documents.title ILIKE ${pattern}, false) OR documents.name ILIKE ${pattern}`,
        'desc',
      )
      .orderBy('documents.effectiveDate', 'desc')
      .orderBy('documents.id')
      .limit(limit)
      .execute();
    return documents.map(({ id }) => id);
  }

  async count(ownerId: string, filter: DocumentFilter, timeZone: string): Promise<number> {
    const { count } = await this.filtered(ownerId, filter, timeZone)
      .select((eb) => eb.fn.countAll().as('count'))
      .executeTakeFirstOrThrow();
    return Number(count);
  }

  async matches(
    ownerId: string,
    id: string,
    filter: DocumentFilter,
    timeZone: string,
  ): Promise<boolean> {
    const document = await this.filtered(ownerId, filter, timeZone)
      .select('documents.id')
      .where('documents.id', '=', id)
      .executeTakeFirst();
    return document !== undefined;
  }

  /** The newest documents that have a thumbnail. */
  async findPreviewIds(
    ownerId: string,
    filter: DocumentFilter,
    timeZone: string,
    limit: number,
  ): Promise<string[]> {
    const documents = await this.filtered(ownerId, filter, timeZone)
      .select('documents.id')
      .where('documents.hasThumbnail', '=', true)
      .orderBy('documents.effectiveDate', 'desc')
      .orderBy('documents.createdAt', 'desc')
      .orderBy('documents.id', 'desc')
      .limit(limit)
      .execute();
    return documents.map(({ id }) => id);
  }

  /** Uses the same dates as the filters `dateFrom` and `dateTo`. */
  async countByYear(ownerId: string, filter: DocumentFilter, timeZone: string) {
    return await this.filtered(ownerId, filter, timeZone)
      .select((eb) => [
        sql<number>`extract(year FROM coalesce(
          documents.document_date::timestamp,
          documents.file_created_at AT TIME ZONE ${timeZone}
        ))::int`.as('year'),
        eb.fn.countAll().as('documentCount'),
      ])
      .groupBy(sql`1`)
      .orderBy(sql`1`, 'desc')
      .execute();
  }

  /**
   * Loads the documents in the order of the IDs. This is separate from
   * `findPage`, so that long texts are only compared for documents of the page.
   */
  async findSummaries(ownerId: string, ids: string[], term?: string) {
    if (ids.length === 0) return [];
    const matches = (condition: (pattern: string) => RawBuilder<boolean>) =>
      term ? condition(containsPattern(term)) : sql<boolean>`false`;

    const documents = await this.db
      .selectFrom('documents')
      .select(SUMMARY_COLUMNS)
      .select(selectTags)
      .select(selectProcessing)
      .select([
        matches(
          (pattern) =>
            sql`coalesce(documents.title ILIKE ${pattern}, false) OR documents.name ILIKE ${pattern}`,
        ).as('matchesName'),
        matches((pattern) => sql`coalesce(documents.text_content ILIKE ${pattern}, false)`).as(
          'matchesContent',
        ),
      ])
      .where('documents.id', 'in', ids)
      .where('documents.ownerId', '=', ownerId)
      .execute();

    const byId = new Map(documents.map((document) => [document.id, document]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  private filtered(ownerId: string, filter: DocumentFilter, timeZone: string) {
    /** The moment at which a day begins for the user. */
    const startOf = (date: string, plusDays = 0) =>
      sql<Date>`((${date}::date + ${plusDays}::int)::timestamp AT TIME ZONE ${timeZone})`;

    return this.db
      .selectFrom('documents')
      .where('documents.ownerId', '=', ownerId)
      .where('documents.deletedAt', 'is', null)
      .$if(filter.q !== undefined, (query) =>
        query.where(matchesText(ownerId, containsPattern(filter.q!))),
      )
      .$if(filter.types !== undefined, (query) =>
        query.where(
          'documents.mimeType',
          'in',
          filter.types!.flatMap((type) => [...DOCUMENT_TYPES[type].mimeTypes]),
        ),
      )
      .$if(filter.extensions !== undefined, (query) =>
        query.where('documents.extension', 'in', filter.extensions!),
      )
      .$if(filter.tags !== undefined, (query) =>
        query.where((eb) => {
          const withTags = eb
            .selectFrom('documentTags')
            .select('documentTags.documentId')
            .where('documentTags.tagId', 'in', filter.tags!);
          if (filter.tagMode === 'any') return eb('documents.id', 'in', withTags);
          return eb(
            'documents.id',
            'in',
            withTags
              .groupBy('documentTags.documentId')
              .having((having) => having.fn.countAll(), '=', filter.tags!.length),
          );
        }),
      )
      .$if(filter.untagged !== undefined, (query) =>
        query.where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('documentTags')
                .select('documentTags.tagId')
                .whereRef('documentTags.documentId', '=', 'documents.id'),
            ),
          ),
        ),
      )
      .$if(filter.dateFrom !== undefined, (query) =>
        query.where(
          sql<boolean>`(documents.document_date >= ${filter.dateFrom}::date OR (
            documents.document_date IS NULL
            AND documents.file_created_at >= ${startOf(filter.dateFrom!)}
          ))`,
        ),
      )
      .$if(filter.dateTo !== undefined, (query) =>
        query.where(
          sql<boolean>`(documents.document_date <= ${filter.dateTo}::date OR (
            documents.document_date IS NULL
            AND documents.file_created_at < ${startOf(filter.dateTo!, 1)}
          ))`,
        ),
      )
      .$if(filter.uploadedFrom !== undefined, (query) =>
        query.where('documents.createdAt', '>=', startOf(filter.uploadedFrom!)),
      )
      .$if(filter.uploadedTo !== undefined, (query) =>
        query.where('documents.createdAt', '<', startOf(filter.uploadedTo!, 1)),
      )
      .$if(filter.minSize !== undefined, (query) =>
        query.where('documents.size', '>=', filter.minSize!),
      )
      .$if(filter.maxSize !== undefined, (query) =>
        query.where('documents.size', '<=', filter.maxSize!),
      )
      .$if(filter.state !== undefined, (query) =>
        query.where(processingState(), '=', filter.state!),
      );
  }
}

/**
 * A subquery with two separate parts, because PostgreSQL cannot use the text
 * index if one condition asks for the text or the tags.
 */
function matchesText(ownerId: string, pattern: string): RawBuilder<boolean> {
  return sql<boolean>`documents.id IN (
    SELECT candidate.id FROM documents AS candidate
    WHERE candidate.owner_id = ${ownerId}
      AND candidate.deleted_at IS NULL
      AND (
        candidate.title ILIKE ${pattern}
        OR candidate.name ILIKE ${pattern}
        OR candidate.notes ILIKE ${pattern}
        OR candidate.text_content ILIKE ${pattern}
        OR document_custom_fields_text(candidate.custom_fields) ILIKE ${pattern}
      )
    UNION
    SELECT document_tags.document_id FROM document_tags
    JOIN tags ON tags.id = document_tags.tag_id
    WHERE tags.owner_id = ${ownerId} AND tags.name ILIKE ${pattern}
  )`;
}
