import { z } from 'zod';
import { isoDateSchema, textSchema, uuidSchema } from './common';
import { documentProcessingStateSchema } from './document-tasks';
import { documentMatchTypeSchema, documentSummaryResponseSchema } from './documents';

/** Groups of file types that people think of as one kind of document. */
export const DOCUMENT_TYPES = {
  pdf: { mimeTypes: ['application/pdf'], extensions: ['.pdf'] },
  word: {
    mimeTypes: [
      'application/msword',
      'application/rtf',
      'text/rtf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.oasis.opendocument.text',
    ],
    extensions: ['.docx', '.doc', '.odt', '.rtf'],
  },
  spreadsheet: {
    mimeTypes: [
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.oasis.opendocument.spreadsheet',
      'text/csv',
    ],
    extensions: ['.xlsx', '.xls', '.ods', '.csv'],
  },
  presentation: {
    mimeTypes: [
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.oasis.opendocument.presentation',
    ],
    extensions: ['.pptx', '.ppt', '.odp'],
  },
  text: { mimeTypes: ['text/plain', 'text/markdown'], extensions: ['.txt', '.md'] },
  web: { mimeTypes: ['text/html', 'application/xhtml+xml'], extensions: ['.html', '.xhtml'] },
} as const satisfies Record<string, { mimeTypes: string[]; extensions: string[] }>;
export type DocumentType = keyof typeof DOCUMENT_TYPES;
export const documentTypeSchema = z.enum(
  Object.keys(DOCUMENT_TYPES) as [DocumentType, ...DocumentType[]],
);

export const DOCUMENT_SORTS = [
  'date-desc',
  'date-asc',
  'uploaded-desc',
  'uploaded-asc',
  'title-asc',
  'title-desc',
  'size-desc',
  'size-asc',
] as const;
export const documentSortSchema = z.enum(DOCUMENT_SORTS);
export type DocumentSort = z.infer<typeof documentSortSchema>;
export const DEFAULT_DOCUMENT_SORT: DocumentSort = 'date-desc';

const list = <T extends z.ZodType>(item: T) =>
  z
    .array(item)
    .min(1)
    .max(50)
    .transform((values) => [...new Set(values)]);
const byteCountSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

/**
 * Everything that decides which documents are shown, and in which order. All
 * conditions must apply. Dates are inclusive.
 */
export const documentFilterSchema = z
  .object({
    q: textSchema(200).min(1).optional(),
    types: list(documentTypeSchema).optional(),
    extensions: list(z.string().regex(/^\.[a-z0-9]{1,16}$/)).optional(),
    tags: list(uuidSchema).optional(),
    /** Whether a document needs all of the tags (default) or only one of them. */
    tagMode: z.enum(['all', 'any']).optional(),
    untagged: z.literal(true).optional(),
    /** The document date, or the date of the file if there is none. */
    dateFrom: isoDateSchema.optional(),
    dateTo: isoDateSchema.optional(),
    uploadedFrom: isoDateSchema.optional(),
    uploadedTo: isoDateSchema.optional(),
    minSize: byteCountSchema.optional(),
    maxSize: byteCountSchema.optional(),
    state: documentProcessingStateSchema.optional(),
    sort: documentSortSchema.optional(),
  })
  .strict();
export type DocumentFilter = z.infer<typeof documentFilterSchema>;
export type DocumentFilterKey = keyof DocumentFilter;

const LIST_KEYS = ['types', 'extensions', 'tags'] as const satisfies DocumentFilterKey[];
const NUMBER_KEYS = ['minSize', 'maxSize'] as const satisfies DocumentFilterKey[];
const FILTER_KEYS = Object.keys(documentFilterSchema.shape) as DocumentFilterKey[];

/** Turns the text of a URL parameter into the value of the filter. */
function decode(key: DocumentFilterKey, value: string): unknown {
  if ((LIST_KEYS as readonly string[]).includes(key)) return value.split(',');
  if ((NUMBER_KEYS as readonly string[]).includes(key)) {
    return /^\d+$/.test(value) ? Number(value) : value;
  }
  if (key === 'untagged') return value === 'true' ? true : value;
  return value;
}

/** Writes a filter as URL parameters, for links and for `GET /document/filter`. */
export function documentFilterToParams(filter: DocumentFilter): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = filter[key];
    if (value === undefined || (key === 'sort' && value === DEFAULT_DOCUMENT_SORT)) continue;
    params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  return params;
}

/** Reads a filter from a URL. Ignores what is not valid, because people edit and shorten links. */
export function documentFilterFromParams(params: URLSearchParams): DocumentFilter {
  const filter: Record<string, unknown> = {};
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (value === null) continue;
    const parsed = documentFilterSchema.shape[key].safeParse(decode(key, value));
    if (parsed.success && parsed.data !== undefined) filter[key] = parsed.data;
  }
  return filter as DocumentFilter;
}

export const DOCUMENT_PAGE_SIZE = 60;
export const MAX_DOCUMENT_PAGE_SIZE = 200;

const timeZoneSchema = z
  .string()
  .max(64)
  .regex(/^[A-Za-z]+(?:[/_+-][A-Za-z0-9]+)*$/)
  .refine((timeZone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone });
      return true;
    } catch {
      return false;
    }
  }, 'must be the name of a time zone');

/** The query of `GET /document/filter`: the filter as URL parameters and the page to load. */
export const documentPageQuerySchema = z
  .record(z.string(), z.string())
  .transform((params) =>
    Object.fromEntries(
      Object.entries(params).map(([key, value]) => [
        key,
        key === 'limit' ? Number(value) : decode(key as DocumentFilterKey, value),
      ]),
    ),
  )
  .pipe(
    documentFilterSchema.extend({
      /** The last document of the previous page. */
      cursor: uuidSchema.optional(),
      limit: z.number().int().min(1).max(MAX_DOCUMENT_PAGE_SIZE).default(DOCUMENT_PAGE_SIZE),
      /** Decides when a day begins. */
      timeZone: timeZoneSchema.default('UTC'),
    }),
  );
export type DocumentPageQuery = z.infer<typeof documentPageQuerySchema>;

/** The same filters as for the documents, without anything about pages. */
export const documentTagCountsQuerySchema = documentPageQuerySchema.transform(
  ({ cursor: _cursor, limit: _limit, ...query }) => query,
);
export type DocumentTagCountsQuery = z.infer<typeof documentTagCountsQuerySchema>;

/** How the documents of a filter can be narrowed down further. */
export const documentTagCountsResponseSchema = z.object({
  tags: z.array(z.object({ id: uuidSchema, count: z.number().int().positive() })),
  untagged: z.number().int().nonnegative(),
});
export type DocumentTagCountsResponse = z.infer<typeof documentTagCountsResponseSchema>;

export const filteredDocumentResponseSchema = documentSummaryResponseSchema.extend({
  /** Where the text was found; null without a text search. */
  matchType: documentMatchTypeSchema.nullable(),
});
export type FilteredDocumentResponse = z.infer<typeof filteredDocumentResponseSchema>;

export const documentPageResponseSchema = z.object({
  items: z.array(filteredDocumentResponseSchema),
  /** Number of matching documents on all pages. Only counted for the first page. */
  total: z.number().int().nonnegative().nullable(),
  /** Loads the next page; null on the last one. */
  nextCursor: uuidSchema.nullable(),
});
export type DocumentPageResponse = z.infer<typeof documentPageResponseSchema>;
