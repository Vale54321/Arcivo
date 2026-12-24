import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { connect } from 'node:net';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

// The conversion always fails here, because there is no Gotenberg.
let server;
let ada;
let grace;

before(async () => {
  server = await startServer();
  const adminToken = await logIn(server, ADMIN);
  ada = await createUser(server, adminToken, 'Ada');
  grace = await createUser(server, adminToken, 'Grace');
});
after(() => server?.stop());

async function api(user, method, path) {
  const response = await request(server, method, path, { token: user.token });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : undefined };
}

async function upload(name) {
  const body = new FormData();
  body.append('documentData', new Blob([randomUUID()]), name);
  const response = await request(server, 'POST', '/v1/document', {
    token: ada.token,
    headers: { 'x-arcivo-filename': name },
    body,
  });
  return (await response.json()).id;
}

async function waitFor(check, message) {
  const deadline = Date.now() + 20_000;
  while (!(await check())) {
    if (Date.now() > deadline) assert.fail(`${message}\n${server.output().slice(-3000)}`);
    await delay(100);
  }
}

const state = async (id) => (await api(ada, 'GET', `/v1/document/${id}`)).body.processingState;
const names = async (filter) =>
  (await api(ada, 'GET', `/v1/document/filter?state=${filter}`)).body.items.map(({ name }) => name);
const task = async (id) =>
  (await server.db.query('SELECT * FROM document_tasks WHERE document_id = $1', [id])).rows[0];

/** Sends one command to Valkey, which also accepts plain text. */
async function valkey(command) {
  const socket = connect(Number(process.env.TEST_REDIS_PORT), '127.0.0.1');
  socket.write(`${command}\r\n`);
  const [answer] = await socket.take(1).toArray();
  socket.destroy();
  assert.equal(String(answer).trim(), '+OK');
}

test('a failed conversion is saved, listed and can be retried', async () => {
  const id = await upload('kaputt.txt');
  assert.equal(await state(id), 'processing');
  assert.deepEqual(await names('processing'), ['kaputt.txt']);

  await waitFor(async () => (await state(id)) === 'failed', 'The failure was not saved');
  assert.deepEqual(await names('failed'), ['kaputt.txt']);
  assert.deepEqual(await names('processing'), []);
  assert.deepEqual((await api(ada, 'GET', `/v1/document/${id}`)).body.failedSteps, ['conversion']);

  const [listed] = (await api(ada, 'GET', '/v1/document/tasks')).body;
  assert.equal(listed.documentId, id);
  assert.equal(listed.documentName, 'kaputt.txt');
  assert.deepEqual([listed.type, listed.status, listed.attempts], ['conversion', 'failed', 3]);
  // The message can contain internal paths and addresses.
  assert.ok((await task(id)).error);
  assert.equal('error' in listed, false);

  // Other users neither see it nor can they retry it.
  assert.deepEqual((await api(grace, 'GET', '/v1/document/tasks')).body, []);
  assert.equal((await api(grace, 'POST', `/v1/document/${id}/retry`)).status, 404);
  assert.equal(await state(id), 'failed');

  assert.equal((await api(ada, 'POST', `/v1/document/${id}/retry`)).status, 204);
  assert.equal(await state(id), 'processing');
  // A second click changes nothing.
  assert.equal((await api(ada, 'POST', `/v1/document/${id}/retry`)).status, 204);
  await waitFor(async () => (await task(id)).status === 'failed', 'It was not tried again');
  assert.equal((await task(id)).attempts, 3);
  assert.equal((await api(ada, 'GET', '/v1/document')).body.length, 1);
});

test('steps are found again after Valkey lost its data and the backend restarted', async () => {
  // Old enough that nobody waits for their job any more, and without a job.
  const lost = async (status) => {
    const { rows } = await server.db.query(
      `INSERT INTO documents (owner_id, checksum, name, extension, size, mime_type, file_created_at, created_at)
       VALUES ($1, $2, $3, '.txt', 1, 'text/plain', now(), now() - interval '1 hour') RETURNING id`,
      [ada.id, Buffer.from(randomUUID()), `${status}.txt`],
    );
    if (status !== 'none') {
      await server.db.query(
        `INSERT INTO document_tasks (document_id, type, status, updated_at)
         VALUES ($1, 'conversion', $2, now() - interval '1 hour')`,
        [rows[0].id, status],
      );
    }
    return rows[0].id;
  };
  const [queued, active, none] = [await lost('queued'), await lost('active'), await lost('none')];
  await valkey('FLUSHALL');

  const second = await startServer();
  try {
    await waitFor(async () => (await task(active)).status === 'failed', 'It is still running');
    assert.match((await task(active)).error, /disappeared/);
    for (const id of [queued, none]) {
      await waitFor(async () => (await task(id))?.status === 'failed', 'It did not run again');
      assert.equal((await task(id)).attempts, 3);
    }
  } finally {
    await second.stop();
  }
});
