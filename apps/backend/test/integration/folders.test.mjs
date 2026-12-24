import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

// The app shows saved searches as folders that fill themselves.

let server;
let adminToken;

before(async () => {
  server = await startServer();
  adminToken = await logIn(server, ADMIN);
});
after(() => server?.stop());

async function api(user, method, path, json) {
  const response = await request(server, method, path, { token: user.token, json });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : undefined };
}

async function insert(user, name, values = {}) {
  const row = {
    owner_id: user.id,
    checksum: Buffer.from(randomUUID()),
    name,
    extension: '.pdf',
    size: 1000,
    mime_type: 'application/pdf',
    file_created_at: '2026-01-01T12:00:00Z',
    ...values,
  };
  const columns = Object.keys(row);
  const { rows } = await server.db.query(
    `INSERT INTO documents (${columns}) VALUES (${columns.map((_, i) => `$${i + 1}`)}) RETURNING id`,
    Object.values(row),
  );
  return rows[0].id;
}

const createTag = async (user, name) =>
  (await api(user, 'POST', '/v1/tags', { name, color: 'green' })).body.id;
const createFolder = async (user, name, filter) =>
  (await api(user, 'POST', '/v1/saved-searches', { name, filter })).body.id;
const add = (user, folder, documentId, extra) =>
  api(user, 'POST', `/v1/saved-searches/${folder}/documents`, { documentId, ...extra });
const tagIds = async (user, id) =>
  (await api(user, 'GET', `/v1/document/${id}`)).body.tags.map((tag) => tag.id);
const contents = async (user) => (await api(user, 'GET', '/v1/saved-searches/contents')).body;

test('a document gets the tags of the folder and can be in several', async () => {
  const ada = await createUser(server, adminToken, 'Ada');
  const [home, tax, old] = await Promise.all(
    ['Wohnung', 'Steuer', 'Alt'].map((name) => createTag(ada, name)),
  );
  const power = await insert(ada, 'strom.pdf');
  await api(ada, 'PATCH', `/v1/document/${power}`, { tagIds: [old, home] });
  const homeFolder = await createFolder(ada, 'Wohnung', { tags: [home] });
  const bothFolder = await createFolder(ada, 'Wohnen und Steuer', { tags: [home, tax] });

  const added = await add(ada, bothFolder, power);
  assert.equal(added.status, 200, JSON.stringify(added.body));
  // Only the new tag, so that undoing this keeps the others.
  assert.deepEqual(added.body.addedTagIds, [tax]);
  assert.equal(added.body.document.id, power);
  assert.deepEqual((await tagIds(ada, power)).sort(), [home, tax, old].sort());
  assert.deepEqual((await add(ada, bothFolder, power)).body.addedTagIds, []);

  const counts = new Map((await contents(ada)).map(({ id, documentCount }) => [id, documentCount]));
  assert.equal(counts.get(homeFolder), 1);
  assert.equal(counts.get(bothFolder), 1);
});

test('a document that would still not be in the folder stays as it is', async () => {
  const ada = await createUser(server, adminToken, 'Ada');
  const [home, tax] = [await createTag(ada, 'Wohnung'), await createTag(ada, 'Steuer')];
  // In Berlin the new year has already begun.
  const night = await insert(ada, 'nacht.pdf', { file_created_at: '2025-12-31T23:30:00Z' });
  const folder = await createFolder(ada, '2026', { tags: [home], dateFrom: '2026-01-01' });

  assert.equal((await add(ada, folder, night, { timeZone: 'UTC' })).status, 409);
  assert.deepEqual(await tagIds(ada, night), []);
  assert.equal((await add(ada, folder, night, { timeZone: 'Europe/Berlin' })).status, 200);
  assert.deepEqual(await tagIds(ada, night), [home]);

  const other = await insert(ada, 'gas.pdf');
  for (const [name, filter] of [
    ['Text', { q: 'gas' }],
    ['Oder', { tags: [home, tax], tagMode: 'any' }],
  ]) {
    const unclear = await createFolder(ada, name, filter);
    assert.equal((await add(ada, unclear, other)).status, 409);
  }
  assert.equal((await api(ada, 'DELETE', `/v1/tags/${home}`)).status, 204);
  assert.equal((await add(ada, folder, other)).status, 400);
  assert.deepEqual(await tagIds(ada, other), []);
});

test('contents and years leave out the trash', async () => {
  const ada = await createUser(server, adminToken, 'Ada');
  const ready = { has_thumbnail: true };
  const newest = await insert(ada, 'a.pdf', { ...ready, document_date: '2026-03-01' });
  const older = await insert(ada, 'b.pdf', { ...ready, document_date: '2024-03-01' });
  await insert(ada, 'c.pdf', { document_date: '2024-12-31' });
  // Without a document date the date of the file counts, in the time zone of the user.
  await insert(ada, 'd.pdf', { file_created_at: '2025-12-31T23:30:00Z' });
  const trashed = await insert(ada, 'e.pdf', {
    ...ready,
    document_date: '2026-05-01',
    deleted_at: new Date(),
  });
  const folder = await createFolder(ada, 'PDF', { types: ['pdf'] });

  assert.deepEqual(await contents(ada), [
    { id: folder, documentCount: 4, previewIds: [newest, older] },
  ]);
  const years = async (query) =>
    (await api(ada, 'GET', `/v1/document/filter/years?${query}`)).body.map(
      ({ year, documentCount }) => [year, documentCount],
    );
  assert.deepEqual(await years('types=pdf'), [
    [2026, 1],
    [2025, 1],
    [2024, 2],
  ]);
  assert.deepEqual(await years('types=pdf&timeZone=Europe/Berlin'), [
    [2026, 2],
    [2024, 2],
  ]);
  assert.deepEqual(await years('types=word'), []);

  const tag = await createTag(ada, 'Wohnung');
  const home = await createFolder(ada, 'Wohnung', { tags: [tag] });
  assert.equal((await add(ada, home, trashed)).status, 404);
  const { rowCount } = await server.db.query('SELECT 1 FROM document_tags WHERE document_id = $1', [
    trashed,
  ]);
  assert.equal(rowCount, 0);
});

test('folders and documents of another user stay private', async () => {
  const ada = await createUser(server, adminToken, 'Ada');
  const bob = await createUser(server, adminToken, 'Bob');
  const secret = await insert(ada, 'geheim.pdf', { has_thumbnail: true });
  const tag = await createTag(ada, 'Geheim');
  const folder = await createFolder(ada, 'Geheim', { tags: [tag] });
  await add(ada, folder, secret);
  const own = await insert(bob, 'meins.pdf');
  const bobsTag = await createTag(bob, 'Meins');
  const bobsFolder = await createFolder(bob, 'Meins', { tags: [bobsTag] });
  // Nothing stops a client from saving the ID of a tag that belongs to someone else.
  const foreignTag = await createFolder(bob, 'Fremd', { tags: [tag] });

  assert.equal((await add(bob, folder, own)).status, 404);
  assert.equal((await add(bob, bobsFolder, secret)).status, 404);
  assert.equal((await add(bob, foreignTag, own)).status, 400);
  assert.deepEqual(await tagIds(ada, secret), [tag]);
  assert.deepEqual(await tagIds(bob, own), []);
  assert.deepEqual(
    (await contents(bob)).map(({ documentCount, previewIds }) => [documentCount, previewIds]),
    [
      [0, []],
      [0, []],
    ],
  );
  assert.deepEqual((await api(bob, 'GET', `/v1/document/filter/years?tags=${tag}`)).body, []);

  for (const [method, path] of [
    ['GET', '/v1/saved-searches/contents'],
    ['POST', `/v1/saved-searches/${folder}/documents`],
    ['GET', '/v1/document/filter/years'],
  ]) {
    assert.equal((await request(server, method, path)).status, 401, `${method} ${path}`);
  }
});
