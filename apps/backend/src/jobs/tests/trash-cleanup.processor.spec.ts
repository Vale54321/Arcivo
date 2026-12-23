import { Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { TrashService } from 'document/trash.service';
import { SettingsService } from 'settings/settings.service';
import { TrashCleanupProcessor } from '../processors/trash-cleanup.processor';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

describe(TrashCleanupProcessor.name, () => {
  const queue = { removeJobScheduler: jest.fn(), upsertJobScheduler: jest.fn() };
  const purgeExpired = jest.fn();
  let logError: jest.SpyInstance;

  const createProcessor = (retentionDays: number) =>
    new TrashCleanupProcessor(
      queue as unknown as Queue,
      { retentionDays, purgeExpired } as unknown as TrashService,
      { watch: (_keys: unknown, update: () => void) => update() } as unknown as SettingsService,
    );

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it('schedules an hourly cleanup', () => {
    createProcessor(30).onApplicationBootstrap();

    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'purge_trash',
      { every: 60 * 60 * 1000 },
      expect.objectContaining({ name: 'purge_trash' }),
    );
    expect(queue.removeJobScheduler).not.toHaveBeenCalled();
  });

  it('removes the schedule when documents are kept forever', () => {
    createProcessor(0).onApplicationBootstrap();

    expect(queue.removeJobScheduler).toHaveBeenCalledWith('purge_trash');
    expect(queue.upsertJobScheduler).not.toHaveBeenCalled();
  });

  it('starts the app even if Valkey is unavailable', async () => {
    const failure = new Error('connection refused');
    queue.upsertJobScheduler.mockRejectedValue(failure);

    expect(() => createProcessor(30).onApplicationBootstrap()).not.toThrow();
    await new Promise(setImmediate);

    expect(logError).toHaveBeenCalledWith(expect.any(String), failure);
  });

  it('purges expired documents', async () => {
    await createProcessor(30).process();

    expect(purgeExpired).toHaveBeenCalledTimes(1);
  });
});
