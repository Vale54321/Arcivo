import type { DocumentSummaryResponse } from '@arcivo/api-contracts';
import type { DocumentEntity } from 'database/database.types';

type DocumentSummary = Pick<
  DocumentEntity,
  'id' | 'name' | 'size' | 'mimeType' | 'fileCreatedAt' | 'createdAt' | 'hasThumbnail'
>;

export function toSummaryResponse(document: DocumentSummary): DocumentSummaryResponse {
  return {
    id: document.id,
    name: document.name,
    // PostgreSQL bigint values are strings by default; file sizes are safely
    // representable as JSON numbers for this application.
    size: Number(document.size),
    mimeType: document.mimeType,
    fileCreatedAt: document.fileCreatedAt.toISOString(),
    createdAt: document.createdAt.toISOString(),
    hasThumbnail: document.hasThumbnail,
  };
}
