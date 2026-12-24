import {
  ExecutionContext,
  INestApplication,
  NotFoundException,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtAuthGuard } from 'auth/guards/jwt-auth.guard';
import type { Request } from 'express';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { DocumentTaskService } from 'jobs/document-task.service';
import { DocumentController } from '../document.controller';
import { DocumentService } from '../document.service';
import { TrashService } from '../trash.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

const userId = '22222222-2222-4222-8222-222222222222';
const id = '11111111-1111-4111-8111-111111111111';

describe(DocumentController.name, () => {
  const service = {
    getAllDocuments: jest.fn(),
    getDocumentArchive: jest.fn(),
    getDocumentById: jest.fn(),
    getDocumentFile: jest.fn(),
    getDocumentThumbnailPath: jest.fn(),
    resolveExistingUpload: jest.fn(),
    searchDocuments: jest.fn(),
    updateDocument: jest.fn(),
    uploadDocument: jest.fn(),
  };
  const trashService = {
    deletePermanently: jest.fn(),
    getTrashedDocuments: jest.fn(),
    moveToTrash: jest.fn(),
    restore: jest.fn(),
  };
  const startDirectory = process.cwd();
  let workDir: string;
  let app: INestApplication<Server>;

  beforeAll(async () => {
    // Uploads are written to ./temp/uploads.
    workDir = await mkdtemp(join(tmpdir(), 'arcivo-controller-'));
    process.chdir(workDir);

    const moduleRef = await Test.createTestingModule({
      controllers: [DocumentController],
      providers: [
        { provide: DocumentService, useValue: service },
        { provide: TrashService, useValue: trashService },
        { provide: DocumentTaskService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext): boolean {
          context.switchToHttp().getRequest<Request & { user?: object }>().user = { id: userId };
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication<INestApplication<Server>>();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    await rm('temp', { recursive: true, force: true });
    await mkdir('temp/uploads', { recursive: true });
  });

  afterAll(async () => {
    await app.close();
    process.chdir(startDirectory);
    await rm(workDir, { recursive: true, force: true });
  });

  const url = (path = '') => `/api/v1/document${path}`;

  describe('upload', () => {
    it('passes the file and its original name to the service', async () => {
      service.uploadDocument.mockResolvedValue({ status: 'created', id });

      await request(app.getHttpServer())
        .post(url())
        .set('x-arcivo-filename', encodeURIComponent('Büro.pdf'))
        .field('fileCreatedAt', '2026-08-01T00:00:00.000Z')
        .attach('documentData', Buffer.from('content'), 'ignored.pdf')
        .expect(201, { status: 'created', id });

      expect(service.resolveExistingUpload).not.toHaveBeenCalled();
      expect(service.uploadDocument).toHaveBeenCalledWith(
        userId,
        { fileCreatedAt: '2026-08-01T00:00:00.000Z' },
        expect.objectContaining({ size: 7 }),
        'Büro.pdf',
      );
    });

    it.each(['duplicate', 'restored'])(
      'answers with "%s" before the file is stored',
      async (status) => {
        service.resolveExistingUpload.mockResolvedValue({ status, id });

        await request(app.getHttpServer())
          .post(url())
          .set('x-arcivo-filename', 'invoice.pdf')
          .set('x-arcivo-checksum', 'abcdef')
          .attach('documentData', Buffer.from('content'), 'invoice.pdf')
          .expect(200, { status, id });

        expect(service.resolveExistingUpload).toHaveBeenCalledWith(userId, 'abcdef');
        expect(service.uploadDocument).not.toHaveBeenCalled();
        await expect(readdir('temp/uploads')).resolves.toEqual([]);
      },
    );

    it('stores a file whose checksum is unknown', async () => {
      service.resolveExistingUpload.mockResolvedValue(null);
      service.uploadDocument.mockResolvedValue({ status: 'created', id });

      await request(app.getHttpServer())
        .post(url())
        .set('x-arcivo-filename', 'invoice.pdf')
        .set('x-arcivo-checksum', 'abcdef')
        .attach('documentData', Buffer.from('content'), 'invoice.pdf')
        .expect(201);
    });

    it.each([
      ['a missing file name', undefined, 400],
      ['a malformed file name', '%E0%A4%A', 400],
      ['an unsupported file type', 'photo.png', 415],
    ])('rejects %s', async (_reason, filename, status) => {
      const upload = request(app.getHttpServer()).post(url());
      if (filename) upload.set('x-arcivo-filename', filename);

      await upload.expect(status);

      expect(service.uploadDocument).not.toHaveBeenCalled();
    });

    it('rejects a request without a file', async () => {
      await request(app.getHttpServer())
        .post(url())
        .set('x-arcivo-filename', 'invoice.pdf')
        .field('fileCreatedAt', '2026-08-01T00:00:00.000Z')
        .expect(400);

      expect(service.uploadDocument).not.toHaveBeenCalled();
    });
  });

  describe('downloads', () => {
    it.each([
      ['file', service.getDocumentFile, 'text/plain'],
      ['archive', service.getDocumentArchive, 'application/pdf'],
    ])('sends the %s with its name', async (route, getFile, contentType) => {
      await writeFile('download', 'content');
      getFile.mockResolvedValue({ path: 'download', name: 'Büro', mimeType: 'text/plain' });

      const response = await request(app.getHttpServer())
        .get(url(`/${id}/${route}`))
        .buffer(true)
        .parse((incoming, done) => {
          const chunks: Buffer[] = [];
          incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
          incoming.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(getFile).toHaveBeenCalledWith(userId, id);
      expect((response.body as Buffer).toString()).toBe('content');
      expect(response.headers['content-type']).toContain(contentType);
      expect(response.headers['content-disposition']).toContain(`filename*=UTF-8''B%C3%BCro`);
    });

    it('sends the thumbnail as WebP', async () => {
      await writeFile('thumbnail', 'content');
      service.getDocumentThumbnailPath.mockResolvedValue('thumbnail');

      await request(app.getHttpServer())
        .get(url(`/${id}/thumbnail`))
        .expect(200)
        .expect('Content-Type', 'image/webp');
      expect(existsSync('thumbnail')).toBe(true);
    });

    it('passes on that a document does not exist', async () => {
      service.getDocumentFile.mockRejectedValue(new NotFoundException());

      await request(app.getHttpServer())
        .get(url(`/${id}/file`))
        .expect(404);
    });
  });

  it('trims the search query and rejects an empty one', async () => {
    service.searchDocuments.mockResolvedValue([]);

    await request(app.getHttpServer()).get(url('/search')).query({ q: ' rent ' }).expect(200, []);
    await request(app.getHttpServer()).get(url('/search')).query({ q: ' ' }).expect(400);
    await request(app.getHttpServer()).get(url('/search')).expect(400);

    expect(service.searchDocuments.mock.calls).toEqual([[userId, 'rent']]);
  });

  it('does not mistake the trash for a document', async () => {
    trashService.getTrashedDocuments.mockResolvedValue([]);

    await request(app.getHttpServer()).get(url('/trash')).expect(200, []);

    expect(trashService.getTrashedDocuments).toHaveBeenCalledWith(userId);
    expect(service.getDocumentById).not.toHaveBeenCalled();
  });

  it('separates moving to the trash, restoring and permanent deletion', async () => {
    const server = app.getHttpServer();

    await request(server)
      .delete(url(`/${id}`))
      .expect(204);
    expect(trashService.moveToTrash).toHaveBeenCalledWith(userId, id);
    expect(trashService.deletePermanently).not.toHaveBeenCalled();

    await request(server)
      .post(url(`/trash/${id}/restore`))
      .expect(204);
    expect(trashService.restore).toHaveBeenCalledWith(userId, id);

    await request(server)
      .delete(url(`/trash/${id}`))
      .expect(204);
    expect(trashService.deletePermanently).toHaveBeenCalledWith(userId, id);
  });

  it('validates metadata updates', async () => {
    service.updateDocument.mockResolvedValue({ id });
    const update = (body: object) =>
      request(app.getHttpServer())
        .patch(url(`/${id}`))
        .send(body);

    await update({ title: ' Rent ' }).expect(200);
    for (const body of [{}, { title: 'a\nb' }, { name: 'renamed.pdf' }, { ownerId: userId }]) {
      await update(body).expect(400);
    }

    expect(service.updateDocument.mock.calls).toEqual([[userId, id, { title: 'Rent' }]]);
  });

  it('rejects ids that are not UUIDs', async () => {
    const server = app.getHttpServer();

    await request(server).get(url('/42')).expect(400);
    await request(server).get(url('/42/file')).expect(400);
    await request(server).delete(url('/42')).expect(400);
    await request(server).delete(url('/trash/42')).expect(400);
  });
});
