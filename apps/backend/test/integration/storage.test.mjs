import assert from 'node:assert/strict';
import { access, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

let server;
let ada;

before(async () => {
  server = await startServer();
  ada = await createUser(server, await logIn(server, ADMIN), 'Ada');
});
after(() => server?.stop());

async function upload(name, content) {
  const body = new FormData();
  body.append('documentData', new Blob([content]), name);
  const response = await request(server, 'POST', '/v1/document', {
    token: ada.token,
    headers: { 'x-arcivo-filename': name },
    body,
  });
  return { httpStatus: response.status, ...(await response.json()) };
}

async function listNames(path = '/v1/document') {
  const response = await request(server, 'GET', path, { token: ada.token });
  assert.equal(response.status, 200);
  return (await response.json()).map(({ name }) => name);
}

function storedFile(bucket, id, extension) {
  return join(server.storageRoot, bucket, id.slice(0, 2), id.slice(2, 4), `${id}${extension}`);
}

const exists = (path) =>
  access(path).then(
    () => true,
    () => false,
  );

/** Sends one command to Valkey, which also accepts plain text. */
async function valkey(command) {
  const socket = connect(Number(process.env.TEST_REDIS_PORT), '127.0.0.1');
  socket.write(`${command}\r\n`);
  const [answer] = await socket.take(1).toArray();
  socket.destroy();
  assert.equal(String(answer).trim(), '+OK');
}

describe('a failed upload leaves nothing behind and can be repeated', () => {
  test('when the file cannot be stored', async () => {
    const bucket = join(server.storageRoot, 'upload');
    const aside = `${bucket}-aside`;
    await mkdir(bucket, { recursive: true });
    await rename(bucket, aside);
    // A file in place of the directory: nothing can be stored below it.
    await writeFile(bucket, '');
    try {
      assert.equal((await upload('disk.txt', 'disk')).httpStatus, 500);
    } finally {
      await rm(bucket);
      await rename(aside, bucket);
    }
    assert.deepEqual(await listNames(), []);

    const { status, id } = await upload('disk.txt', 'disk');
    assert.equal(status, 'created');
    assert.ok(await exists(storedFile('upload', id, '.txt')));
  });

  test('when the conversion cannot be started', async () => {
    const before = await listNames();
    // Valkey refuses new jobs, as it does when its memory is full.
    await valkey('CONFIG SET maxmemory 1');
    try {
      assert.equal((await upload('queue.txt', 'queue')).httpStatus, 500);
    } finally {
      await valkey('CONFIG SET maxmemory 0');
    }
    assert.deepEqual(await listNames(), before);

    assert.equal((await upload('queue.txt', 'queue')).status, 'created');
  });
});

test('a document stays in the trash until all of its files are deleted', async () => {
  const { id } = await upload('stubborn.txt', 'stubborn');
  const original = storedFile('upload', id, '.txt');
  const archive = storedFile('archive', id, '.pdf');
  // A directory cannot be deleted like a file.
  await mkdir(archive, { recursive: true });
  const trashed = await request(server, 'DELETE', `/v1/document/${id}`, { token: ada.token });
  assert.equal(trashed.status, 204);
  const deletePermanently = async () =>
    (await request(server, 'DELETE', `/v1/document/trash/${id}`, { token: ada.token })).status;

  assert.equal(await deletePermanently(), 500);
  assert.deepEqual(await listNames('/v1/document/trash'), ['stubborn.txt']);
  assert.ok(await exists(original), 'a restored document still has its original file');

  await rm(archive, { recursive: true });
  await mkdir(dirname(archive), { recursive: true });
  await writeFile(archive, 'archive');
  assert.equal(await deletePermanently(), 204);
  assert.deepEqual(await listNames('/v1/document/trash'), []);
  assert.equal(await exists(original), false);
  assert.equal(await exists(archive), false);
});
