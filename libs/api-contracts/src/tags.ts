import { z } from 'zod';
import { singleLineTextSchema, uuidSchema } from './common';

/** Names instead of hex values, so that clients can use readable shades in light and dark mode. */
export const TAG_COLORS = [
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'violet',
  'pink',
  'gray',
] as const;
export const tagColorSchema = z.enum(TAG_COLORS);
export type TagColor = z.infer<typeof tagColorSchema>;

const tagNameSchema = singleLineTextSchema(50).min(1, 'name must contain a non-space character');
const tagDescriptionSchema = singleLineTextSchema(200)
  .transform((value) => value || null)
  .nullable();

export const createTagRequestSchema = z
  .object({
    name: tagNameSchema,
    color: tagColorSchema,
    description: tagDescriptionSchema.optional(),
  })
  .strict();
export type CreateTagRequest = z.infer<typeof createTagRequestSchema>;

export const updateTagRequestSchema = z
  .object({
    name: tagNameSchema.optional(),
    color: tagColorSchema.optional(),
    description: tagDescriptionSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one tag field is required');
export type UpdateTagRequest = z.infer<typeof updateTagRequestSchema>;

/** A tag as it appears on a document. */
export const documentTagResponseSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  color: tagColorSchema,
});
export type DocumentTagResponse = z.infer<typeof documentTagResponseSchema>;

export const tagResponseSchema = documentTagResponseSchema.extend({
  description: z.string().nullable(),
  /** Documents with this tag, without those in the trash. */
  documentCount: z.number().int().nonnegative(),
});
export type TagResponse = z.infer<typeof tagResponseSchema>;

export const tagsResponseSchema = z.array(tagResponseSchema);
export type TagsResponse = z.infer<typeof tagsResponseSchema>;
