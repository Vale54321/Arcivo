import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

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

async function api(user, method, path, json) {
  const response = await request(server, method, path, { token: user.token, json });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : undefined };
}

async function uploadText(user, { folderId, content = randomUUID() } = {}) {
  const body = new FormData();
  if (folderId) body.append('folderId', folderId);
  body.append('documentData', new Blob([content]), 'scan.txt');
  const response = await request(server, 'POST', '/v1/document', {
    token: user.token,
    headers: { 'x-arcivo-filename': 'scan.txt' },
    body,
  });
  return { status: response.status, body: await response.json() };
}

async function createFolder(user, name, parentId) {
  const { status, body } = await api(user, 'POST', '/v1/folders', {
    name,
    color: 'blue',
    parentId,
  });
  assert.equal(status, 201);
  return body;
}

async function findIds(user, query) {
  const { status, body } = await api(user, 'GET', `/v1/document/filter?${query}`);
  assert.equal(status, 200);
  return body.items.map((document) => document.id).sort();
}

test('documents are found in their folder, below it and on the pile', async () => {
  const house = await createFolder(ada, 'Haus');
  const energy = await createFolder(ada, 'Strom', house.id);
  const inHouse = (await uploadText(ada, { folderId: house.id })).body.id;
  const inEnergy = (await uploadText(ada, { folderId: energy.id })).body.id;
  const loose = (await uploadText(ada)).body.id;

  assert.deepEqual(await findIds(ada, `folder=${house.id}`), [inHouse]);
  assert.deepEqual(
    await findIds(ada, `folder=${house.id}&subfolders=true`),
    [inHouse, inEnergy].sort(),
  );
  assert.deepEqual(await findIds(ada, 'unfiled=true'), [loose]);

  const moved = await api(ada, 'PATCH', `/v1/document/${loose}`, { folderId: energy.id });
  assert.equal(moved.body.folderId, energy.id);
  assert.deepEqual(await findIds(ada, 'unfiled=true'), []);

  await api(ada, 'DELETE', `/v1/document/${loose}`);
  const { body: folders } = await api(ada, 'GET', '/v1/folders');
  assert.deepEqual(
    folders.map(({ name, parentId, documentCount }) => [name, parentId, documentCount]),
    [
      ['Haus', null, 1],
      ['Strom', house.id, 1],
    ],
  );
});

test('a deleted folder keeps its documents, also those in the trash', async () => {
  const car = await createFolder(ada, 'Auto');
  const repairs = await createFolder(ada, 'Werkstatt', car.id);
  const kept = (await uploadText(ada, { folderId: repairs.id })).body.id;
  const trashed = (await uploadText(ada, { folderId: car.id })).body.id;
  await api(ada, 'DELETE', `/v1/document/${trashed}`);

  assert.equal((await api(ada, 'DELETE', `/v1/folders/${car.id}`)).status, 204);
  const { body: folders } = await api(ada, 'GET', '/v1/folders');
  assert.ok(!folders.some(({ id }) => id === car.id || id === repairs.id));

  await api(ada, 'POST', `/v1/document/trash/${trashed}/restore`);
  assert.deepEqual(await findIds(ada, 'unfiled=true'), [kept, trashed].sort());
});

test('a file that already exists stays where it is', async () => {
  const first = await createFolder(ada, 'Erster');
  const second = await createFolder(ada, 'Zweiter');
  const content = randomUUID();
  const { body: original } = await uploadText(ada, { folderId: first.id, content });
  const { body: copy } = await uploadText(ada, { folderId: second.id, content });

  assert.deepEqual(copy, { status: 'duplicate', id: original.id });
  assert.deepEqual(await findIds(ada, `folder=${first.id}`), [original.id]);
});

test('names are unique next to each other and three levels are the limit', async () => {
  const taxes = await createFolder(ada, 'Steuer');
  const year = await createFolder(ada, '2026', taxes.id);
  const receipts = await createFolder(ada, 'Belege', year.id);
  await createFolder(ada, 'Steuer', taxes.id);

  const create = (name, parentId) =>
    api(ada, 'POST', '/v1/folders', { name, color: 'red', parentId });
  assert.equal((await create('steuer')).status, 409);
  assert.equal((await create('BELEGE', year.id)).status, 409);
  assert.equal((await create('Zu tief', receipts.id)).status, 400);

  const pinned = await api(ada, 'PATCH', `/v1/folders/${taxes.id}`, { pinned: true });
  assert.equal(pinned.body.pinned, true);
  assert.equal((await api(ada, 'GET', '/v1/folders')).body[0].id, taxes.id);
});

test('folders of other users stay private', async () => {
  const secret = await createFolder(ada, 'Privat');
  const inSecret = (await uploadText(ada, { folderId: secret.id })).body.id;
  const own = (await uploadText(bob)).body.id;

  assert.deepEqual((await api(bob, 'GET', '/v1/folders')).body, []);
  assert.equal((await api(bob, 'PATCH', `/v1/folders/${secret.id}`, { name: 'X' })).status, 404);
  assert.equal((await api(bob, 'DELETE', `/v1/folders/${secret.id}`)).status, 404);
  const child = { name: 'X', color: 'red', parentId: secret.id };
  assert.equal((await api(bob, 'POST', '/v1/folders', child)).status, 400);
  assert.equal(
    (await api(bob, 'PATCH', `/v1/document/${own}`, { folderId: secret.id })).status,
    400,
  );
  assert.equal((await uploadText(bob, { folderId: secret.id })).status, 400);
  assert.deepEqual(await findIds(bob, `folder=${secret.id}&subfolders=true`), []);
  assert.deepEqual(await findIds(ada, `folder=${secret.id}`), [inSecret]);
});
