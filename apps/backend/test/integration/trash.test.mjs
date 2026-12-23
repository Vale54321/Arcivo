import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Queue, QueueEvents } from 'bullmq';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

const RETENTION_DAYS = 30; // The default of TRASH_RETENTION_DAYS.
const connection = { host: '127.0.0.1', port: Number(process.env.TEST_REDIS_PORT) };

let server;
let ada;
let bob;

before(async () => {
  server = await startServer();
  const adminToken = await logIn(server, ADMIN);
  ada = await createUser(server, adminToken, 'Ada');
  bob = await createUser(server, adminToken, 'Bob');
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

/** Waits until the backend waits for a row that another transaction has locked. */
async function waitForBlockedQuery() {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const { rowCount } = await server.db.query(
      "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
    );
    if (rowCount > 0) return;
    await delay(20);
  }
  throw new Error('No query is waiting for a lock');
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

test('emptying the trash only deletes the trashed documents of the user', async () => {
  const trashed = [await createTrashedDocument(ada), await createTrashedDocument(ada)];
  const restored = await createTrashedDocument(ada);
  assert.equal(await call(ada, 'POST', `/trash/${restored}/restore`), 204);
  const kept = [restored, await createDocument(ada), await createTrashedDocument(bob)];

  assert.equal(await call(ada, 'DELETE', '/trash'), 204);

  assert.deepEqual(await listIds(ada, '/trash'), []);
  for (const id of trashed) {
    assert.ok(!(await exists(id)));
    assert.equal(await countFiles(id), 0);
  }
  for (const id of kept) {
    assert.ok(await exists(id));
    assert.equal(await countFiles(id), 3);
  }

  assert.equal(await call(ada, 'DELETE', '/trash'), 204, 'an empty trash is not an error');
});

test('a document restored while the trash is emptied is kept', async () => {
  const id = await createTrashedDocument(ada);
  const client = await server.db.connect();
  try {
    // The uncommitted restore blocks the deletion after it has found the document.
    await client.query('BEGIN');
    await client.query('UPDATE documents SET deleted_at = NULL WHERE id = $1', [id]);
    const emptied = call(ada, 'DELETE', '/trash');
    await waitForBlockedQuery();
    await client.query('COMMIT');
    assert.equal(await emptied, 204);
  } finally {
    // Ends the transaction as well if the test failed in between.
    client.release(true);
  }

  assert.ok((await listIds(ada)).includes(id));
  assert.equal(await countFiles(id), 3);
});

test('documents that cannot be deleted stay in the trash and are reported', async () => {
  const failing = await createTrashedDocument(ada);
  const other = await createTrashedDocument(ada);
  await server.db.query(`
    CREATE FUNCTION refuse_delete() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN RAISE EXCEPTION 'refused by the test'; END $$;
    CREATE TRIGGER refuse_delete BEFORE DELETE ON documents
      FOR EACH ROW WHEN (OLD.id = '${failing}') EXECUTE FUNCTION refuse_delete();
  `);
  try {
    assert.equal(await call(ada, 'DELETE', '/trash'), 500);
  } finally {
    await server.db.query('DROP FUNCTION refuse_delete CASCADE');
  }

  assert.deepEqual(await listIds(ada, '/trash'), [failing]);
  assert.equal(await countFiles(failing), 3);
  assert.ok(!(await exists(other)));
  assert.equal(await countFiles(other), 0);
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
