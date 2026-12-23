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

export const JOB_OPTS = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 1000 },
};
