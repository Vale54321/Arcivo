import type {
  DocumentProcessing,
  DocumentSummaryResponse,
  DocumentTagResponse,
} from '@arcivo/api-contracts';
import type { DocumentEntity } from 'database/database.types';

type DocumentSummary = Pick<
  DocumentEntity,
  | 'id'
  | 'name'
  | 'title'
  | 'documentDate'
  | 'size'
  | 'mimeType'
  | 'fileCreatedAt'
  | 'createdAt'
  | 'hasThumbnail'
  | 'folderId'
> &
  DocumentProcessing & { tags: DocumentTagResponse[] };

export function toSummaryResponse(document: DocumentSummary): DocumentSummaryResponse {
  return {
    id: document.id,
    name: document.name,
    title: document.title,
    documentDate: document.documentDate,
    tags: document.tags,
    // PostgreSQL bigint values are strings by default; file sizes are safely
    // representable as JSON numbers for this application.
    size: Number(document.size),
    mimeType: document.mimeType,
    fileCreatedAt: document.fileCreatedAt.toISOString(),
    createdAt: document.createdAt.toISOString(),
    hasThumbnail: document.hasThumbnail,
    processingState: document.processingState,
    failedSteps: document.failedSteps,
    folderId: document.folderId,
  };
}
