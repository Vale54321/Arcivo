import { z } from 'zod';
import { isoDateTimeSchema, singleLineTextSchema, uuidSchema } from './common';
import { documentFilterSchema } from './document-filters';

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
