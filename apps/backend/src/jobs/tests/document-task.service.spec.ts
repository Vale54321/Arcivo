import { Logger } from '@nestjs/common';
import { APP_EVENTS } from '@arcivo/api-contracts';
import type { Job } from 'bullmq';
import type { EventService } from 'events/event.service';
import type { DocumentTaskRepository } from '../document-task.repository';
import { DocumentTaskService } from '../document-task.service';
import type { JobService } from '../job.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

const documentId = '11111111-1111-4111-8111-111111111111';
const ownerId = '22222222-2222-4222-8222-222222222222';
const key = { documentId, type: 'text' as const };

describe(DocumentTaskService.name, () => {
  const tasks = {
    markCompleted: jest.fn(),
    markFailed: jest.fn(),
    markInterrupted: jest.fn(),
    markWaitingForRetry: jest.fn(),
    requeueFailedForOwner: jest.fn(),
    findProcessing: jest.fn(),
    findUnfinishedForOwner: jest.fn(),
    findUnchangedSince: jest.fn(),
    addMissingConversions: jest.fn(),
  };
  const jobs = { addToQueue: jest.fn(), enqueue: jest.fn(), hasJob: jest.fn() };
  const publish = jest.fn();
  let service: DocumentTaskService;

  beforeEach(() => {
    jest.resetAllMocks();
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation();
    }
    tasks.addMissingConversions.mockResolvedValue(0);
    service = new DocumentTaskService(
      tasks as unknown as DocumentTaskRepository,
      jobs as unknown as JobService,
      { publish } as unknown as EventService,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('tells the owner when the last step is done', async () => {
    const ready = { processingState: 'ready', failedSteps: [] };
    tasks.findProcessing.mockResolvedValueOnce({
      ownerId,
      ...ready,
      processingState: 'processing',
    });
    await service.completed(key);
    expect(publish).not.toHaveBeenCalled();

    tasks.findProcessing.mockResolvedValueOnce({ ownerId, ...ready });
    await service.completed(key);
    expect(publish.mock.calls).toEqual([
      [ownerId, APP_EVENTS.DOCUMENT_PROCESSING_FINISHED, { documentId, ...ready }],
    ]);

    tasks.findProcessing.mockResolvedValueOnce(undefined);
    await service.completed(key);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('tells the owner about a failure only after the last attempt', async () => {
    const error = new Error('broken PDF');
    const failed = { processingState: 'failed', failedSteps: ['text'] };
    tasks.findProcessing.mockResolvedValue({ ownerId, ...failed });

    await service.failed(key, {} as Job, error);
    expect(tasks.markWaitingForRetry).toHaveBeenCalledWith(key, 'broken PDF');
    expect(publish).not.toHaveBeenCalled();

    await service.failed(key, { finishedOn: 1 } as Job, error);
    expect(tasks.markFailed).toHaveBeenCalledWith(key, 'broken PDF');
    expect(publish.mock.calls).toEqual([
      [ownerId, APP_EVENTS.DOCUMENT_PROCESSING_FINISHED, { documentId, ...failed }],
    ]);
  });

  it('retries every failed step, even if one cannot be queued now', async () => {
    tasks.requeueFailedForOwner.mockResolvedValue(['text', 'thumbnail']);
    jobs.addToQueue.mockRejectedValueOnce(new Error('Valkey is down'));

    await service.retryFailed(ownerId, documentId);

    expect(tasks.requeueFailedForOwner).toHaveBeenCalledWith(documentId, ownerId);
    expect(jobs.addToQueue.mock.calls).toEqual([[key], [{ documentId, type: 'thumbnail' }]]);
  });

  it('marks steps without progress as overdue', async () => {
    const now = Date.now();
    const task = (status: string, minutes: number) => ({
      ...key,
      status,
      createdAt: new Date(now),
      updatedAt: new Date(now - minutes * 60_000),
    });
    tasks.findUnfinishedForOwner.mockResolvedValue([
      task('failed', 60),
      task('active', 60),
      task('queued', 5),
    ]);

    const listed = await service.getUnfinishedTasks(ownerId, now);

    expect(listed.map(({ overdue }) => overdue)).toEqual([false, true, false]);
  });

  describe('recovery', () => {
    const task = (status: string) => ({ ...key, status, updatedAt: new Date(0) });

    it('leaves steps alone that still have a job', async () => {
      tasks.findUnchangedSince.mockResolvedValue([task('queued'), task('active')]);
      jobs.hasJob.mockResolvedValue(true);

      await service.recover();

      expect(jobs.enqueue).not.toHaveBeenCalled();
      expect(tasks.markInterrupted).not.toHaveBeenCalled();
    });

    it('queues a waiting step again when its job is missing', async () => {
      tasks.findUnchangedSince.mockResolvedValue([task('queued')]);
      jobs.hasJob.mockResolvedValue(false);

      await service.recover();

      expect(jobs.enqueue).toHaveBeenCalledWith(task('queued'));
    });

    it('reports a running step as failed when its job is missing', async () => {
      tasks.findUnchangedSince.mockResolvedValue([task('active')]);
      tasks.findProcessing.mockResolvedValue({
        ownerId,
        processingState: 'failed',
        failedSteps: ['text'],
      });
      jobs.hasJob.mockResolvedValue(false);

      // The step finished after it was read.
      tasks.markInterrupted.mockResolvedValueOnce(false);
      await service.recover();
      expect(publish).not.toHaveBeenCalled();

      tasks.markInterrupted.mockResolvedValueOnce(true);
      await service.recover();
      expect(publish).toHaveBeenCalledTimes(1);
      expect(jobs.enqueue).not.toHaveBeenCalled();
    });

    it('tries again after an error', async () => {
      tasks.findUnchangedSince.mockRejectedValueOnce(new Error('database unavailable'));
      await expect(service.recover()).resolves.toBeUndefined();

      tasks.findUnchangedSince.mockResolvedValue([]);
      await service.recover();
      expect(tasks.findUnchangedSince).toHaveBeenCalledTimes(2);
    });
  });
});
