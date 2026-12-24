import { z } from 'zod';
import { isoDateTimeSchema, uuidSchema } from './common';

/** The steps that process a document after the upload. */
export const DOCUMENT_TASK_TYPES = ['conversion', 'thumbnail', 'text'] as const;
export const documentTaskTypeSchema = z.enum(DOCUMENT_TASK_TYPES);
export type DocumentTaskType = z.infer<typeof documentTaskTypeSchema>;

export const documentTaskStatusSchema = z.enum(['queued', 'active', 'completed', 'failed']);
export type DocumentTaskStatus = z.infer<typeof documentTaskStatusSchema>;

export const DOCUMENT_PROCESSING_STATES = ['ready', 'processing', 'failed'] as const;
export const documentProcessingStateSchema = z.enum(DOCUMENT_PROCESSING_STATES);
export type DocumentProcessingState = z.infer<typeof documentProcessingStateSchema>;

export const documentProcessingSchema = z.object({
  /** `failed` as soon as one step has failed for good. */
  processingState: documentProcessingStateSchema,
  failedSteps: z.array(documentTaskTypeSchema),
});
export type DocumentProcessing = z.infer<typeof documentProcessingSchema>;

export const documentTaskResponseSchema = z.object({
  documentId: uuidSchema,
  /** The title of the document, or its filename. */
  documentName: z.string(),
  type: documentTaskTypeSchema,
  status: documentTaskStatusSchema,
  attempts: z.number().int().nonnegative(),
  /** The step has been waiting or running for unusually long. */
  overdue: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type DocumentTaskResponse = z.infer<typeof documentTaskResponseSchema>;
export const documentTasksResponseSchema = z.array(documentTaskResponseSchema);
export type DocumentTasksResponse = z.infer<typeof documentTasksResponseSchema>;
