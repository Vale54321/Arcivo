import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { Queue, QueueEvents } from 'bullmq';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

const RETENTION_DAYS = 30; // The default of TRASH_RETENTION_DAYS.
const connection = { host: '127.0.0.1', port: Number(process.env.TEST_REDIS_PORT) };

let server;
let ada;
let bob;
let admin;

before(async () => {
  server = await startServer();
  admin = { token: await logIn(server, ADMIN) };
  ada = await createUser(server, admin.token, 'Ada');
  bob = await createUser(server, admin.token, 'Bob');
});
after(() => server?.stop());

async function call(user, method, path) {
  const response = await request(server, method, `/v1/document${path}`, { token: user.token });
  return response.status;
}

/** A document with the files that the background jobs would add to it. */
async function createDocument(user, content = randomUUID()) {
  const body = new FormData();
  body.append('documentData', new Blob([content]), 'vertrag.txt');
  const response = await request(server, 'POST', '/v1/document', {
    token: user.token,
    headers: { 'x-arcivo-filename': 'vertrag.txt' },
    body,
  });
  const { status, id } = await response.json();
  assert.equal(status, 'created');

  for (const [bucket, extension] of [
    ['archive', '.pdf'],
    ['thumbs', '.webp'],
  ]) {
    const path = join(
      server.storageRoot,
      bucket,
      id.slice(0, 2),
      id.slice(2, 4),
      `${id}${extension}`,
    );
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  return id;
}

async function createTrashedDocument(user, days = 0) {
  const id = await createDocument(user);
  assert.equal(await call(user, 'DELETE', `/${id}`), 204);
  await server.db.query(
    `UPDATE documents SET deleted_at = now() - make_interval(days => $2) WHERE id = $1`,
    [id, days],
  );
  return id;
}

async function listIds(user, path = '') {
  const response = await request(server, 'GET', `/v1/document${path}`, { token: user.token });
  assert.equal(response.status, 200);
  return (await response.json()).map(({ id }) => id);
}

async function countFiles(id) {
  const files = await readdir(server.storageRoot, { recursive: true });
  return files.filter((file) => file.includes(id)).length;
}

async function exists(id) {
  const { rowCount } = await server.db.query('SELECT 1 FROM documents WHERE id = $1', [id]);
  return rowCount === 1;
}

/** Runs the cleanup job now instead of waiting for its hourly schedule. */
async function runCleanup() {
  const queue = new Queue('trash-cleanup', { connection });
  const events = new QueueEvents('trash-cleanup', { connection });
  try {
    await events.waitUntilReady();
    const job = await queue.add('purge_trash', {});
    await job.waitUntilFinished(events, 10_000);
  } finally {
    await events.close();
    await queue.close();
  }
}

test('nobody else can see, restore or delete a document in the trash', async () => {
  const id = await createTrashedDocument(ada);

  for (const other of [bob, admin]) {
    assert.ok(!(await listIds(other, '/trash')).includes(id));
    assert.equal(await call(other, 'POST', `/trash/${id}/restore`), 404);
    assert.equal(await call(other, 'DELETE', `/trash/${id}`), 404);
  }

  assert.deepEqual(await listIds(ada, '/trash'), [id]);
  assert.equal(await countFiles(id), 3);
  assert.equal(await call(ada, 'POST', `/trash/${id}/restore`), 204);
  assert.ok((await listIds(ada)).includes(id));
});

test('uploading the same file does not restore the document of another user', async () => {
  const content = randomUUID();
  const id = await createDocument(ada, content);
  assert.equal(await call(ada, 'DELETE', `/${id}`), 204);

  assert.notEqual(await createDocument(bob, content), id);

  assert.ok((await listIds(ada, '/trash')).includes(id));
});

test('only documents in the trash can be deleted permanently', async () => {
  const id = await createDocument(ada);
  const other = await createTrashedDocument(ada);

  assert.equal(await call(ada, 'DELETE', `/trash/${id}`), 404);
  assert.equal(await countFiles(id), 3);

  assert.equal(await call(ada, 'DELETE', `/${id}`), 204);
  assert.equal(await call(ada, 'DELETE', `/trash/${id}`), 204);
  assert.ok(!(await exists(id)));
  assert.equal(await countFiles(id), 0);

  assert.ok(await exists(other));
  assert.equal(await countFiles(other), 3);
});

test('the cleanup only deletes documents after the retention period', async () => {
  const expired = [
    await createTrashedDocument(ada, RETENTION_DAYS + 1),
    await createTrashedDocument(bob, RETENTION_DAYS + 1),
  ];
  const restored = await createTrashedDocument(ada, RETENTION_DAYS + 1);
  assert.equal(await call(ada, 'POST', `/trash/${restored}/restore`), 204);
  const kept = [
    restored,
    await createDocument(ada),
    await createTrashedDocument(ada),
    await createTrashedDocument(bob, RETENTION_DAYS - 1),
  ];

  await runCleanup();

  for (const id of expired) {
    assert.ok(!(await exists(id)));
    assert.equal(await countFiles(id), 0);
  }
  for (const id of kept) {
    assert.ok(await exists(id));
    assert.equal(await countFiles(id), 3);
  }
});
