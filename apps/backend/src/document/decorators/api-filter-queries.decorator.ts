import { applyDecorators } from '@nestjs/common';
import { ApiQuery } from '@nestjs/swagger';
import {
  DEFAULT_DOCUMENT_SORT,
  DOCUMENT_PAGE_SIZE,
  DOCUMENT_SORTS,
  DOCUMENT_TYPES,
  MAX_DOCUMENT_PAGE_SIZE,
} from '@arcivo/api-contracts';

const QUERIES: Record<string, string> = {
  q: 'Text in the title, filename, tags, notes, custom fields or content',
  types: `Kinds of documents: ${Object.keys(DOCUMENT_TYPES).join(', ')}`,
  extensions: 'File extensions with a dot, such as .docx',
  tags: 'Tag UUIDs',
  tagMode: 'Whether a document needs `all` tags (default) or `any` of them',
  untagged: '`true` returns only documents without tags',
  folder: 'Folder UUID',
  subfolders: '`true` includes the folders below `folder`',
  unfiled: '`true` returns only documents without a folder',
  dateFrom: 'Earliest document date; without one, the date of the file counts',
  dateTo: 'Latest document date',
  uploadedFrom: 'Earliest upload date',
  uploadedTo: 'Latest upload date',
  minSize: 'Smallest size in bytes',
  maxSize: 'Largest size in bytes',
  state: '`ready`, or `processing` for documents without a preview',
  sort: `${DOCUMENT_SORTS.join(', ')} (default: ${DEFAULT_DOCUMENT_SORT})`,
  cursor: 'The `nextCursor` of the previous page',
  limit: `Documents per page, at most ${MAX_DOCUMENT_PAGE_SIZE} (default: ${DOCUMENT_PAGE_SIZE})`,
  timeZone: 'Decides when a day begins, such as Europe/Berlin (default: UTC)',
};

/** Describes the parameters of `documentPageQuerySchema` in the API documentation. */
export const ApiFilterQueries = () =>
  applyDecorators(
    ...Object.entries(QUERIES).map(([name, description]) =>
      ApiQuery({ name, description, required: false, type: String }),
    ),
  );
