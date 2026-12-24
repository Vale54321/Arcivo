import { z } from 'zod';
import {
  isoDateSchema,
  isoDateTimeSchema,
  singleLineTextSchema,
  textSchema,
  uuidSchema,
} from './common';
import { documentProcessingSchema } from './document-tasks';
import { documentTagResponseSchema } from './tags';

export const DOCUMENT_UPLOAD_STATUSES = ['created', 'duplicate', 'restored'] as const;
export const documentUploadStatusSchema = z.enum(DOCUMENT_UPLOAD_STATUSES);
export type DocumentUploadStatus = z.infer<typeof documentUploadStatusSchema>;

/**
 * Where a search term was found: `filename` covers the title and the original
 * filename, `content` the extracted text, `both` stands for these two, and
 * `metadata` for matches in tags, notes and custom fields only.
 */
export const DOCUMENT_MATCH_TYPES = ['filename', 'content', 'both', 'metadata'] as const;
export const documentMatchTypeSchema = z.enum(DOCUMENT_MATCH_TYPES);
export type DocumentMatchType = z.infer<typeof documentMatchTypeSchema>;

export const serializedBufferSchema = z.object({
  type: z.literal('Buffer'),
  data: z.array(z.number().int().min(0).max(255)),
});
export type SerializedBuffer = z.infer<typeof serializedBufferSchema>;

export const documentUploadRequestSchema = z
  .object({
    fileCreatedAt: isoDateTimeSchema.optional(),
    /** Where a new document goes. A document that already exists stays where it is. */
    folderId: uuidSchema.optional(),
  })
  .strict();
export type DocumentUploadRequest = z.infer<typeof documentUploadRequestSchema>;

export const documentCustomFieldSchema = z
  .object({
    name: singleLineTextSchema(100).min(1, 'name must contain a non-space character'),
    value: textSchema(1000),
  })
  .strict();
export type DocumentCustomField = z.infer<typeof documentCustomFieldSchema>;

/** The original filename and the file dates are not part of this, because they never change. */
export const updateDocumentRequestSchema = z
  .object({
    /** Shown instead of the filename. Empty or null shows the filename again. */
    title: singleLineTextSchema(255)
      .transform((value) => value || null)
      .nullable()
      .optional(),
    documentDate: isoDateSchema.nullable().optional(),
    notes: textSchema(10_000)
      .transform((value) => value || null)
      .nullable()
      .optional(),
    /** Replaces all custom fields. */
    customFields: z.array(documentCustomFieldSchema).max(50).optional(),
    /** Null takes the document out of its folder. */
    folderId: uuidSchema.nullable().optional(),
    /** Replaces all tags. */
    tagIds: z
      .array(uuidSchema)
      .max(100)
      .transform((ids) => [...new Set(ids)])
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one document field is required');
export type UpdateDocumentRequest = z.infer<typeof updateDocumentRequestSchema>;

export const documentSummaryResponseSchema = z.object({
  id: uuidSchema,
  /** The original filename. */
  name: z.string(),
  /** Set by the user and shown instead of the filename. */
  title: z.string().nullable(),
  /** The date on the document itself, set by the user. */
  documentDate: isoDateSchema.nullable(),
  tags: z.array(documentTagResponseSchema),
  /** Null while the document is not filed. */
  folderId: uuidSchema.nullable(),
  size: z.number().nonnegative(),
  mimeType: z.string(),
  fileCreatedAt: isoDateTimeSchema,
  createdAt: isoDateTimeSchema,
  hasThumbnail: z.boolean(),
  ...documentProcessingSchema.shape,
});
export type DocumentSummaryResponse = z.infer<typeof documentSummaryResponseSchema>;

export const documentResponseSchema = documentSummaryResponseSchema.extend({
  checksum: serializedBufferSchema,
  extension: z.string(),
  ownerId: uuidSchema,
  textContent: z.string().nullable(),
  notes: z.string().nullable(),
  customFields: z.array(documentCustomFieldSchema),
});
export type DocumentResponse = z.infer<typeof documentResponseSchema>;

export const documentsResponseSchema = z.array(documentSummaryResponseSchema);
export type DocumentsResponse = z.infer<typeof documentsResponseSchema>;

export const trashedDocumentResponseSchema = documentSummaryResponseSchema.extend({
  deletedAt: isoDateTimeSchema,
  /** When the document is deleted permanently; null without automatic cleanup. */
  purgeAt: isoDateTimeSchema.nullable(),
});
export type TrashedDocumentResponse = z.infer<typeof trashedDocumentResponseSchema>;

export const trashedDocumentsResponseSchema = z.array(trashedDocumentResponseSchema);
export type TrashedDocumentsResponse = z.infer<typeof trashedDocumentsResponseSchema>;

export const documentSearchQuerySchema = z
  .object({
    q: z.string().trim().min(1, 'Query parameter "q" is required'),
  })
  .strict();
export type DocumentSearchQuery = z.infer<typeof documentSearchQuerySchema>;

export const documentSearchResultResponseSchema = documentSummaryResponseSchema.extend({
  matchType: documentMatchTypeSchema,
});
export type DocumentSearchResultResponse = z.infer<typeof documentSearchResultResponseSchema>;

export const documentSearchResultsResponseSchema = z.array(documentSearchResultResponseSchema);
export type DocumentSearchResultsResponse = z.infer<typeof documentSearchResultsResponseSchema>;

export const documentUploadResponseSchema = z.object({
  status: documentUploadStatusSchema,
  id: uuidSchema,
});
export type DocumentUploadResponse = z.infer<typeof documentUploadResponseSchema>;
