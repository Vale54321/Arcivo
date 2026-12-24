export const QUEUES = {
  GOTENBERG_CONVERSION: 'gotenberg-conversion',
  THUMBNAIL_PROCESSING: 'thumbnail-processing',
  TEXT_EXTRACTION: 'text-extraction',
  TRASH_CLEANUP: 'trash-cleanup',
};

export const JOB_TYPES = {
  CONVERT_TO_PDF: 'convert_to_pdf',
  GENERATE_THUMBNAIL: 'generate_thumbnail',
  EXTRACT_TEXT: 'extract_text',
  PURGE_TRASH: 'purge_trash',
};

export const TRASH_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

/** How often the backend looks for processing steps whose job is missing. */
export const TASK_RECOVERY_INTERVAL_MS = 5 * 60 * 1000;
/** Younger tasks are left alone, because their job may just be on its way. */
export const TASK_RECOVERY_GRACE_MS = 2 * 60 * 1000;
export const TASK_OVERDUE_MS = 30 * 60 * 1000;

export const JOB_OPTS = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 1000 },
  // The state is in the database. A job that stays would block a retry with the same ID.
  removeOnComplete: true,
  removeOnFail: true,
};
