import { z } from 'zod';
import { singleLineTextSchema, uuidSchema } from './common';
import { tagColorSchema } from './tags';

/** Deeper folders are hard to find again. */
export const MAX_FOLDER_DEPTH = 3;

const folderNameSchema = singleLineTextSchema(50).min(1, 'name must contain a non-space character');

export const createFolderRequestSchema = z
  .object({
    name: folderNameSchema,
    color: tagColorSchema,
    /** The folder that contains the new one. */
    parentId: uuidSchema.nullable().optional(),
    pinned: z.boolean().optional(),
  })
  .strict();
export type CreateFolderRequest = z.infer<typeof createFolderRequestSchema>;

export const updateFolderRequestSchema = z
  .object({
    name: folderNameSchema.optional(),
    color: tagColorSchema.optional(),
    /** Pinned folders come first. */
    pinned: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one folder field is required');
export type UpdateFolderRequest = z.infer<typeof updateFolderRequestSchema>;

export const folderResponseSchema = z.object({
  id: uuidSchema,
  parentId: uuidSchema.nullable(),
  name: z.string(),
  color: tagColorSchema,
  pinned: z.boolean(),
  /** Documents directly in this folder, without those in the trash. */
  documentCount: z.number().int().nonnegative(),
});
export type FolderResponse = z.infer<typeof folderResponseSchema>;

export const foldersResponseSchema = z.array(folderResponseSchema);
export type FoldersResponse = z.infer<typeof foldersResponseSchema>;
