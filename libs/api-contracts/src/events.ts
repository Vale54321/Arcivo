import { z } from 'zod';
import { isoDateTimeSchema, uuidSchema } from './common';
import { documentProcessingSchema } from './document-tasks';

export const APP_EVENTS = {
  DOCUMENT_THUMBNAIL_GENERATED: 'document.thumbnail.generated',
  /** All steps are done, or one of them has failed for good. */
  DOCUMENT_PROCESSING_FINISHED: 'document.processing.finished',
} as const;

const documentEventPayloadSchema = z.object({ documentId: uuidSchema });
const documentProcessingPayloadSchema = documentEventPayloadSchema.extend(
  documentProcessingSchema.shape,
);

export const documentThumbnailGeneratedEventSchema = z.object({
  id: uuidSchema,
  type: z.literal(APP_EVENTS.DOCUMENT_THUMBNAIL_GENERATED),
  occurredAt: isoDateTimeSchema,
  data: documentEventPayloadSchema,
});
export const documentProcessingFinishedEventSchema = z.object({
  id: uuidSchema,
  type: z.literal(APP_EVENTS.DOCUMENT_PROCESSING_FINISHED),
  occurredAt: isoDateTimeSchema,
  data: documentProcessingPayloadSchema,
});

export const appEventSchema = z.discriminatedUnion('type', [
  documentThumbnailGeneratedEventSchema,
  documentProcessingFinishedEventSchema,
]);
export type AppEvent = z.infer<typeof appEventSchema>;
export type AppEventName = AppEvent['type'];
export type AppEventPayloads = {
  [APP_EVENTS.DOCUMENT_THUMBNAIL_GENERATED]: z.infer<typeof documentEventPayloadSchema>;
  [APP_EVENTS.DOCUMENT_PROCESSING_FINISHED]: z.infer<typeof documentProcessingPayloadSchema>;
};
export type EventFor<TName extends AppEventName> = Extract<AppEvent, { type: TName }>;
