import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { StorageBucket } from '../storage.interface';
import { StorageService } from '../storage.service';

const id = 'abcdef11-1111-4111-8111-111111111111';

describe(StorageService.name, () => {
  let root: string;
  let service: StorageService;

  beforeEach(async () => {
    for (const level of ['debug', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation();
    }
    root = await mkdtemp(join(tmpdir(), 'arcivo-storage-'));
    service = new StorageService({ getOrThrow: () => root } as unknown as ConfigService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it('spreads files over directories named after the id', async () => {
    const path = await service.resolveFilePath(id, '.pdf', StorageBucket.ARCHIVE);

    expect(path).toBe(join(root, 'archive', 'ab', 'cd', `${id}.pdf`));
    expect(existsSync(dirname(path))).toBe(false);
  });

  it('creates the directory on request', async () => {
    const path = await service.resolveFilePath(id, '.webp', StorageBucket.THUMBS, true);

    expect(existsSync(dirname(path))).toBe(true);
  });

  it('moves a file', async () => {
    const source = join(root, 'temporary-upload');
    await writeFile(source, 'content');

    const path = await service.moveFileToBucket(source, id, '.txt', StorageBucket.UPLOAD);

    await expect(readFile(path, 'utf8')).resolves.toBe('content');
    expect(existsSync(source)).toBe(false);
  });

  it('reports a file that cannot be moved', async () => {
    await expect(
      service.moveFileToBucket(join(root, 'missing'), id, '.txt', StorageBucket.UPLOAD),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('writes a buffer and replaces an older version', async () => {
    await service.writeBufferToBucket(Buffer.from('old text'), id, '.pdf', StorageBucket.ARCHIVE);
    const path = await service.writeBufferToBucket(
      Buffer.from('new'),
      id,
      '.pdf',
      StorageBucket.ARCHIVE,
    );

    await expect(readFile(path, 'utf8')).resolves.toBe('new');
  });

  it('deletes only the file in the given bucket', async () => {
    const buffer = Buffer.from('content');
    const upload = await service.writeBufferToBucket(buffer, id, '.pdf', StorageBucket.UPLOAD);
    const archive = await service.writeBufferToBucket(buffer, id, '.pdf', StorageBucket.ARCHIVE);

    await service.deleteFromBucket(id, '.pdf', StorageBucket.UPLOAD);

    expect(existsSync(upload)).toBe(false);
    expect(existsSync(archive)).toBe(true);
  });

  it('reports a file that cannot be deleted', async () => {
    // A directory cannot be deleted like a file.
    await service.resolveFilePath(`${id}.pdf/file`, '', StorageBucket.ARCHIVE, true);

    await expect(service.deleteFromBucket(id, '.pdf', StorageBucket.ARCHIVE)).rejects.toThrow();
  });

  it('ignores that a file is already gone', async () => {
    await expect(
      service.deleteFromBucket(id, '.png', StorageBucket.THUMBS),
    ).resolves.toBeUndefined();
  });
});
