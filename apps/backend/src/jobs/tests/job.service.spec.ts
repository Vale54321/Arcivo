import { Queue } from 'bullmq';
import { LoggingService } from 'logging/logging.service';
import type { DocumentTaskRepository } from '../document-task.repository';
import { JobService } from '../job.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

describe(JobService.name, () => {
  const [conversion, thumbnail, text, markQueued] = [jest.fn(), jest.fn(), jest.fn(), jest.fn()];
  const queue = (add: jest.Mock) => ({ add }) as unknown as Queue;
  const service = new JobService(
    queue(conversion),
    queue(thumbnail),
    queue(text),
    { markQueued } as unknown as DocumentTaskRepository,
    { setContext: jest.fn(), log: jest.fn() } as unknown as LoggingService,
  );

  beforeEach(() => jest.resetAllMocks());

  it('adds each job once to its own queue and retries it', async () => {
    const options = (jobId: string) => expect.objectContaining({ attempts: 3, jobId }) as object;

    await service.addPdfConversionJob('a');
    await service.addThumbnailJob('b');
    await service.addTextExtractionJob('c');

    expect(conversion.mock.calls).toEqual([['convert_to_pdf', { documentId: 'a' }, options('a')]]);
    expect(thumbnail.mock.calls).toEqual([
      ['generate_thumbnail', { documentId: 'b' }, options('b')],
    ]);
    expect(text.mock.calls).toEqual([['extract_text', { documentId: 'c' }, options('c')]]);
  });

  it('saves the task before it adds the job', async () => {
    markQueued.mockRejectedValue(new Error('database unavailable'));

    await expect(service.addThumbnailJob('a')).rejects.toThrow('database unavailable');

    expect(thumbnail).not.toHaveBeenCalled();
  });
});
