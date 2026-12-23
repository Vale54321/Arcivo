import { Queue } from 'bullmq';
import { LoggingService } from 'logging/logging.service';
import { JobService } from '../job.service';

describe(JobService.name, () => {
  it('adds each job to its own queue and retries it', async () => {
    const [conversion, thumbnail, text] = [jest.fn(), jest.fn(), jest.fn()];
    const queue = (add: jest.Mock) => ({ add }) as unknown as Queue;
    const service = new JobService(queue(conversion), queue(thumbnail), queue(text), {
      setContext: jest.fn(),
      log: jest.fn(),
    } as unknown as LoggingService);
    const options = expect.objectContaining({ attempts: 3 }) as object;

    await service.addPdfConversionJob('a');
    await service.addThumbnailJob('b');
    await service.addTextExtractionJob('c');

    expect(conversion.mock.calls).toEqual([['convert_to_pdf', { documentId: 'a' }, options]]);
    expect(thumbnail.mock.calls).toEqual([['generate_thumbnail', { documentId: 'b' }, options]]);
    expect(text.mock.calls).toEqual([['extract_text', { documentId: 'c' }, options]]);
  });
});
