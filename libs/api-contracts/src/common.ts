import { z } from 'zod';

export const uuidSchema = z.uuid();
export const isoDateTimeSchema = z.iso.datetime({ offset: true });

const NUL = String.fromCharCode(0);

/** Trimmed text. PostgreSQL cannot store NUL characters, so they are rejected here. */
export const textSchema = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .refine((value) => !value.includes(NUL), 'must not contain NUL characters');

export const singleLineTextSchema = (maxLength: number) =>
  textSchema(maxLength).refine((value) => !/[\r\n]/.test(value), 'must not contain line breaks');

/** A calendar date without time and time zone, such as `2026-12-24`. */
export const isoDateSchema = z.iso
  .date()
  .refine((value) => value >= '0001-01-01', 'must be a date after year 0');

export const idParamsSchema = z
  .object({
    id: uuidSchema,
  })
  .strict();
export type IdParams = z.infer<typeof idParamsSchema>;

export const apiErrorResponseSchema = z.object({
  message: z.union([z.string(), z.array(z.string())]),
  error: z.string().optional(),
  statusCode: z.number().int().optional(),
  errors: z.unknown().optional(),
});
export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;
