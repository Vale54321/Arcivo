import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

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

/** Writes documents directly, because the filters need exact dates and sizes. */
async function insert(user, documents) {
  const ids = {};
  for (const [name, values] of Object.entries(documents)) {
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
    ids[name] = rows[0].id;
  }
  return ids;
}

async function filter(user, params) {
  const response = await api(user, 'GET', `/v1/document/filter?${new URLSearchParams(params)}`);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body;
}

async function names(user, params) {
  return (await filter(user, params)).items.map(({ name }) => name);
}

test('filters can be combined', async () => {
  const ada = await createUser(server, adminToken, 'Ada');
  const word = 'application/vnd.oasis.opendocument.text';
  const ids = await insert(ada, {
    strom: { document_date: '2026-03-14', size: 500, text_content: 'Abschlag 100% bezahlt' },
    gas: { document_date: '2025-12-31', size: 5000, has_thumbnail: true, notes: 'Abschlag' },
    brief: { mime_type: word, extension: '.odt', title: 'Abschlag_2026', size: 2000 },
    trash: { document_date: '2026-03-14', deleted_at: new Date() },
  });
  const tag = async (name) => (await api(ada, 'POST', '/v1/tags', { name, color: 'red' })).body.id;
  const [home, tax] = [await tag('Wohnung'), await tag('Steuer')];
  await api(ada, 'PATCH', `/v1/document/${ids.strom}`, { tagIds: [home, tax] });
  await api(ada, 'PATCH', `/v1/document/${ids.gas}`, { tagIds: [home] });

  for (const [params, expected] of [
    [{}, ['strom', 'brief', 'gas']],
    [{ types: 'word' }, ['brief']],
    [{ types: 'word,pdf', extensions: '.pdf' }, ['strom', 'gas']],
    [{ tags: home }, ['strom', 'gas']],
    [{ tags: `${home},${tax}` }, ['strom']],
    [{ tags: `${home},${tax}`, tagMode: 'any' }, ['strom', 'gas']],
    [{ untagged: 'true' }, ['brief']],
    [{ dateFrom: '2026-01-01' }, ['strom', 'brief']],
    [{ dateTo: '2025-12-31' }, ['gas']],
    [{ dateFrom: '2026-03-14', dateTo: '2026-03-14' }, ['strom']],
    [{ minSize: '2000' }, ['brief', 'gas']],
    [{ minSize: '500', maxSize: '2000' }, ['strom', 'brief']],
    [{ state: 'ready' }, ['gas']],
    [{ state: 'processing' }, ['strom', 'brief']],
    [{ q: 'abschlag' }, ['strom', 'brief', 'gas']],
    [{ q: 'steuer' }, ['strom']],
    [{ q: '100%' }, ['strom']],
    [{ q: 'abschlag_' }, ['brief']],
    [{ q: 'abschlag', tags: home, dateFrom: '2026-01-01' }, ['strom']],
    [{ sort: 'title-asc' }, ['brief', 'gas', 'strom']],
    [{ sort: 'size-desc' }, ['gas', 'brief', 'strom']],
    [{ tags: randomUUID() }, []],
  ]) {
    assert.deepEqual(await names(ada, params), expected, JSON.stringify(params));
    assert.equal((await filter(ada, params)).total, expected.length, JSON.stringify(params));
  }

  const { items } = await filter(ada, { q: 'abschlag' });
  assert.deepEqual(
    items.map(({ matchType }) => matchType),
    ['content', 'filename', 'metadata'],
  );
  assert.equal((await filter(ada, {})).items[0].matchType, null);

  const invalid = await api(ada, 'GET', '/v1/document/filter?types=image');
  assert.equal(invalid.status, 400);
  assert.equal((await api(ada, 'GET', '/v1/document/filter?q=a&q=b')).status, 400);
});

test('days begin at midnight of the user', async () => {
  const ada = await createUser(server, adminToken, 'Ada');
  // In Berlin it is already the next day.
  const late = '2026-03-13T23:30:00Z';
  await insert(ada, { night: { file_created_at: late, created_at: late } });

  for (const [from, to] of [
    ['dateFrom', 'dateTo'],
    ['uploadedFrom', 'uploadedTo'],
  ]) {
    for (const [timeZone, day] of [
      ['UTC', '2026-03-13'],
      ['Europe/Berlin', '2026-03-14'],
    ]) {
      const other = day === '2026-03-13' ? '2026-03-14' : '2026-03-13';
      assert.deepEqual(await names(ada, { [from]: day, [to]: day, timeZone }), ['night']);
      assert.deepEqual(await names(ada, { [from]: other, [to]: other, timeZone }), []);
    }
  }
});

test('pages neither skip nor repeat documents in any order', async () => {
  const ada = await createUser(server, adminToken, 'Ada');
  const documents = {};
  for (let index = 0; index < 23; index += 1) {
    // Many equal values, and timestamps that differ only in microseconds.
    documents[`doc-${index}`] = {
      title: index % 2 ? `Titel ${index % 3}` : null,
      size: index % 4,
      document_date: index % 3 ? null : `2026-02-0${1 + (index % 2)}`,
      created_at: `2026-05-01T10:00:00.12300${index % 5}Z`,
    };
  }
  await insert(ada, documents);

  for (const field of ['date', 'uploaded', 'title', 'size']) {
    const orders = {};
    for (const direction of ['asc', 'desc']) {
      const sort = `${field}-${direction}`;
      const all = await names(ada, { sort });
      const seen = [];
      let cursor;
      do {
        const page = await filter(ada, { sort, limit: 5, ...(cursor && { cursor }) });
        assert.equal(page.total, cursor ? null : 23);
        seen.push(...page.items.map(({ name }) => name));
        cursor = page.nextCursor;
      } while (cursor);
      assert.equal(new Set(seen).size, 23, sort);
      assert.deepEqual(seen, all, sort);
      orders[direction] = all;
    }
    assert.deepEqual(orders.asc, orders.desc.toReversed(), field);
  }
});

test('filters and saved searches of another user stay private', async () => {
  const ada = await createUser(server, adminToken, 'Ada');
  const bob = await createUser(server, adminToken, 'Bob');
  const { geheim } = await insert(ada, { geheim: { text_content: 'geheim' } });
  const tag = (await api(ada, 'POST', '/v1/tags', { name: 'Geheim', color: 'red' })).body;
  await api(ada, 'PATCH', `/v1/document/${geheim}`, { tagIds: [tag.id] });
  const saved = (
    await api(ada, 'POST', '/v1/saved-searches', { name: 'Geheim', filter: { tags: [tag.id] } })
  ).body;

  for (const params of [{}, { q: 'geheim' }, { tags: tag.id }, { cursor: geheim }]) {
    assert.deepEqual((await filter(bob, params)).items, [], JSON.stringify(params));
  }
  const path = `/v1/saved-searches/${saved.id}`;
  assert.deepEqual((await api(bob, 'GET', '/v1/saved-searches')).body, []);
  assert.equal((await api(bob, 'PATCH', path, { name: 'Meins' })).status, 404);
  assert.equal((await api(bob, 'DELETE', path)).status, 404);
  assert.deepEqual((await api(ada, 'GET', '/v1/saved-searches')).body, [saved]);
  for (const [method, route] of [
    ['GET', '/v1/saved-searches'],
    ['POST', '/v1/saved-searches'],
    ['PATCH', path],
    ['DELETE', path],
  ]) {
    assert.equal((await request(server, method, route)).status, 401, `${method} ${route}`);
  }
});

test('searches can be saved, renamed, changed and deleted', async () => {
  const ada = await createUser(server, adminToken, 'Ada');
  const filterOfSearch = { q: '[2026]', types: ['pdf'], minSize: 10, untagged: true };
  const created = await api(ada, 'POST', '/v1/saved-searches', {
    name: 'Rechnungen',
    filter: filterOfSearch,
    pinned: true,
  });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.filter, filterOfSearch);
  assert.equal(created.body.pinned, true);

  const duplicate = { name: 'rechnungen', filter: { q: 'x' } };
  assert.equal((await api(ada, 'POST', '/v1/saved-searches', duplicate)).status, 409);

  const path = `/v1/saved-searches/${created.body.id}`;
  const changes = { name: 'Belege', filter: { sort: 'size-desc' }, pinned: false };
  const changed = await api(ada, 'PATCH', path, changes);
  assert.deepEqual(changed.body, { ...created.body, ...changes });
  assert.deepEqual((await api(ada, 'GET', '/v1/saved-searches')).body, [changed.body]);

  assert.equal((await api(ada, 'PATCH', path, { filter: {} })).status, 400);
  assert.equal((await api(ada, 'DELETE', path)).status, 204);
  assert.deepEqual((await api(ada, 'GET', '/v1/saved-searches')).body, []);
});

test('tags are counted within the filter and only for the owner', async () => {
  const ada = await createUser(server, adminToken, 'Ada');
  const bob = await createUser(server, adminToken, 'Bob');
  const ids = await insert(ada, { rent: {}, power: {}, letter: {}, deleted: {} });
  const tag = async (name) => (await api(ada, 'POST', '/v1/tags', { name, color: 'blue' })).body.id;
  const [home, energy] = [await tag('Wohnung'), await tag('Strom')];
  const setTags = (id, tagIds) => api(ada, 'PATCH', `/v1/document/${id}`, { tagIds });
  await setTags(ids.rent, [home]);
  await setTags(ids.power, [home, energy]);
  await setTags(ids.deleted, [energy]);
  await api(ada, 'DELETE', `/v1/document/${ids.deleted}`);

  const counts = async (user, query = '') =>
    (await api(user, 'GET', `/v1/document/filter/tags?${query}`)).body;
  assert.deepEqual(await counts(ada), {
    tags: [
      { id: home, count: 2 },
      { id: energy, count: 1 },
    ],
    untagged: 1,
  });
  assert.deepEqual(await counts(ada, `tags=${energy}`), {
    tags: [
      { id: energy, count: 1 },
      { id: home, count: 1 },
    ],
    untagged: 0,
  });
  assert.deepEqual(await counts(bob, `tags=${home}`), { tags: [], untagged: 0 });
  assert.equal((await api(ada, 'GET', '/v1/document/filter/tags?sort=name')).status, 400);
});
