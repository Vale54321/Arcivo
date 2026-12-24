import { z } from 'zod';
import { isoDateTimeSchema, singleLineTextSchema, uuidSchema } from './common';
import { documentFilterSchema, timeZoneQuerySchema, type DocumentFilter } from './document-filters';
import { documentSummaryResponseSchema } from './documents';

const nameSchema = singleLineTextSchema(100).min(1, 'name must contain a non-space character');
const filterSchema = documentFilterSchema.refine(
  (filter) => Object.values(filter).some((value) => value !== undefined),
  'At least one filter is required',
);

export const createSavedSearchRequestSchema = z
  .object({
    name: nameSchema,
    filter: filterSchema,
    /** Shows the search in the navigation. */
    pinned: z.boolean().default(false),
  })
  .strict();
export type CreateSavedSearchRequest = z.infer<typeof createSavedSearchRequestSchema>;

export const updateSavedSearchRequestSchema = z
  .object({
    name: nameSchema.optional(),
    filter: filterSchema.optional(),
    pinned: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export type UpdateSavedSearchRequest = z.infer<typeof updateSavedSearchRequestSchema>;

export const savedSearchResponseSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  filter: documentFilterSchema,
  pinned: z.boolean(),
  createdAt: isoDateTimeSchema,
});
export type SavedSearchResponse = z.infer<typeof savedSearchResponseSchema>;

export const savedSearchesResponseSchema = z.array(savedSearchResponseSchema);
export type SavedSearchesResponse = z.infer<typeof savedSearchesResponseSchema>;

/**
 * Whether documents can be put into the saved search by hand, which gives them
 * its tags. With a choice between tags it would be unclear which one to give.
 */
export function acceptsDocuments({ tags, tagMode, untagged }: DocumentFilter): boolean {
  if (!tags?.length || untagged) return false;
  return tags.length === 1 || tagMode !== 'any';
}

/** What is in a saved search, to show it as a folder. */
export const savedSearchContentResponseSchema = z.object({
  id: uuidSchema,
  /** Matching documents, without those in the trash. */
  documentCount: z.number().int().nonnegative(),
  /** The newest matching documents that have a thumbnail. */
  previewIds: z.array(uuidSchema),
});
export type SavedSearchContentResponse = z.infer<typeof savedSearchContentResponseSchema>;

export const savedSearchContentsResponseSchema = z.array(savedSearchContentResponseSchema);
export type SavedSearchContentsResponse = z.infer<typeof savedSearchContentsResponseSchema>;

export const addToSavedSearchRequestSchema = timeZoneQuerySchema.extend({
  documentId: uuidSchema,
});
export type AddToSavedSearchRequest = z.infer<typeof addToSavedSearchRequestSchema>;

export const addToSavedSearchResponseSchema = z.object({
  document: documentSummaryResponseSchema,
  /** The tags that the document did not have before, to undo this. */
  addedTagIds: z.array(uuidSchema),
});
export type AddToSavedSearchResponse = z.infer<typeof addToSavedSearchResponseSchema>;
