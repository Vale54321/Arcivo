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

async function uploadText(user, name = 'scan.txt') {
  const body = new FormData();
  body.append('documentData', new Blob([randomUUID()]), name);
  const response = await request(server, 'POST', '/v1/document', {
    token: user.token,
    headers: { 'x-arcivo-filename': encodeURIComponent(name) },
    body,
  });
  assert.ok(response.ok);
  return (await response.json()).id;
}

async function createTag(user, name, color = 'blue') {
  const { status, body } = await api(user, 'POST', '/v1/tags', { name, color });
  assert.equal(status, 201);
  return body;
}

async function search(user, term) {
  const { status, body } = await api(
    user,
    'GET',
    `/v1/document/search?q=${encodeURIComponent(term)}`,
  );
  if (status === 404) return [];
  assert.equal(status, 200);
  return body.map(({ id, matchType }) => ({ id, matchType }));
}

test('metadata is stored exactly as it was entered', async () => {
  const id = await uploadText(ada);
  const tag = await createTag(ada, `Steuer ${randomUUID().slice(0, 8)}`);
  // Texts that look like JSON must stay texts.
  const metadata = {
    title: '[2026]',
    documentDate: '2026-01-01',
    notes: '{"a": 1}\nzweite Zeile',
    customFields: [
      { name: 'Betrag', value: '[42]' },
      { name: 'Vertrag', value: '' },
    ],
  };

  const updated = await api(ada, 'PATCH', `/v1/document/${id}`, { ...metadata, tagIds: [tag.id] });
  assert.equal(updated.status, 200);
  const { body } = await api(ada, 'GET', `/v1/document/${id}`);
  assert.deepEqual(updated.body, body);
  for (const [key, value] of Object.entries(metadata)) assert.deepEqual(body[key], value, key);
  assert.deepEqual(body.tags, [{ id: tag.id, name: tag.name, color: 'blue' }]);
  assert.equal(body.name, 'scan.txt');

  // Fields that are not sent stay as they are.
  await api(ada, 'PATCH', `/v1/document/${id}`, { title: null });
  const partly = (await api(ada, 'GET', `/v1/document/${id}`)).body;
  assert.deepEqual(partly, { ...body, title: null });

  const listed = (await api(ada, 'GET', '/v1/document')).body.find((doc) => doc.id === id);
  assert.equal(listed.documentDate, '2026-01-01');
  assert.deepEqual(listed.tags, body.tags);
});

test('the search finds title, tags, notes and custom fields', async () => {
  const id = await uploadText(ada);
  const word = (prefix) => `${prefix}${randomUUID().replaceAll('-', '')}`;
  const [title, notes, field, value, tagName] = ['t', 'n', 'f', 'v', 's'].map(word);
  const tag = await createTag(ada, tagName);
  await api(ada, 'PATCH', `/v1/document/${id}`, {
    title,
    notes,
    customFields: [{ name: field, value: `100% ${value}` }],
    tagIds: [tag.id],
  });

  assert.deepEqual(await search(ada, title.toUpperCase()), [{ id, matchType: 'filename' }]);
  for (const term of [notes, field, value, tagName, `100% ${value}`]) {
    assert.deepEqual(await search(ada, term), [{ id, matchType: 'metadata' }], term);
    assert.deepEqual(await search(bob, term), []);
  }
  // Placeholders of the database are ordinary characters, and so are JSON keys.
  assert.deepEqual(await search(ada, `100_${value}`), []);
  assert.deepEqual(await search(ada, '"value"'), []);
});

test('tags can be created, reused, changed and deleted', async () => {
  const first = await uploadText(ada);
  const second = await uploadText(ada);
  const tag = await createTag(ada, 'Versicherung', 'green');
  for (const id of [first, second]) {
    assert.equal((await api(ada, 'PATCH', `/v1/document/${id}`, { tagIds: [tag.id] })).status, 200);
  }
  const find = async () => (await api(ada, 'GET', '/v1/tags')).body.find(({ id }) => id === tag.id);
  assert.equal((await find()).documentCount, 2);

  // Documents in the trash do not count.
  await api(ada, 'DELETE', `/v1/document/${second}`);
  assert.equal((await find()).documentCount, 1);

  assert.equal(
    (await api(ada, 'POST', '/v1/tags', { name: ' VERSICHERUNG ', color: 'red' })).status,
    409,
  );
  const other = await createTag(ada, 'Auto');
  assert.equal(
    (await api(ada, 'PATCH', `/v1/tags/${other.id}`, { name: 'versicherung' })).status,
    409,
  );

  const changed = await api(ada, 'PATCH', `/v1/tags/${tag.id}`, {
    name: 'Policen',
    color: 'pink',
    description: 'Alle Verträge',
  });
  assert.deepEqual(changed.body, {
    id: tag.id,
    name: 'Policen',
    color: 'pink',
    description: 'Alle Verträge',
    documentCount: 1,
  });
  assert.deepEqual((await api(ada, 'GET', `/v1/document/${first}`)).body.tags, [
    { id: tag.id, name: 'Policen', color: 'pink' },
  ]);

  assert.equal((await api(ada, 'DELETE', `/v1/tags/${tag.id}`)).status, 204);
  assert.deepEqual((await api(ada, 'GET', `/v1/document/${first}`)).body.tags, []);
});

test('tags of another user stay private', async () => {
  const tag = await createTag(ada, 'Geheim');
  const id = await uploadText(bob);

  assert.ok(!(await api(bob, 'GET', '/v1/tags')).body.some((entry) => entry.id === tag.id));
  assert.equal((await api(bob, 'PATCH', `/v1/tags/${tag.id}`, { name: 'Meins' })).status, 404);
  assert.equal((await api(bob, 'DELETE', `/v1/tags/${tag.id}`)).status, 404);
  const assigned = await api(bob, 'PATCH', `/v1/document/${id}`, {
    title: 'Mit fremdem Tag',
    tagIds: [tag.id],
  });
  assert.equal(assigned.status, 400);
  const document = (await api(bob, 'GET', `/v1/document/${id}`)).body;
  assert.equal(document.title, null);
  assert.deepEqual(document.tags, []);

  // The same name is free for every user.
  assert.equal((await createTag(bob, 'Geheim')).documentCount, 0);
  for (const [method, path] of [
    ['GET', '/v1/tags'],
    ['POST', '/v1/tags'],
    ['PATCH', `/v1/tags/${tag.id}`],
    ['DELETE', `/v1/tags/${tag.id}`],
  ]) {
    assert.equal((await request(server, method, path)).status, 401, `${method} ${path}`);
  }
});
