import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

// Valid bodies, so that a request can only fail because of the owner. A new
// route with a body needs an entry here.
const BODIES = { 'PATCH /v1/document/{id}': { title: 'Taken over' } };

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

async function upload(user, name, content, headers = {}) {
  const body = new FormData();
  body.append('documentData', new Blob([content]), name);
  const response = await request(server, 'POST', '/v1/document', {
    token: user.token,
    headers: { 'x-arcivo-filename': encodeURIComponent(name), ...headers },
    body,
  });
  assert.ok(response.ok, `upload failed with ${response.status}`);
  return await response.json();
}

async function store(bucket, id, extension, content) {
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

/** A document with everything that the background jobs would add to it. */
async function createProcessedDocument(user) {
  const word = `secret${randomUUID().replaceAll('-', '')}`;
  const content = `Vertrag ${word}`;
  const { id } = await upload(user, 'vertrag.txt', content);
  await store('archive', id, '.pdf', `archive ${word}`);
  await store('thumbs', id, '.webp', `thumbnail ${word}`);
  await server.db.query(
    'UPDATE documents SET has_thumbnail = true, text_content = $2 WHERE id = $1',
    [id, content],
  );
  return { id, word, content };
}

async function getDocument(user, id) {
  const response = await request(server, 'GET', `/v1/document/${id}`, { token: user.token });
  assert.equal(response.status, 200);
  return await response.json();
}

async function listIds(user, path = '/v1/document') {
  const response = await request(server, 'GET', path, { token: user.token });
  assert.equal(response.status, 200);
  return (await response.json()).map(({ id }) => id);
}

async function moveToTrash(user, id) {
  const response = await request(server, 'DELETE', `/v1/document/${id}`, { token: user.token });
  assert.equal(response.status, 204);
}

async function search(user, word) {
  return await request(server, 'GET', `/v1/document/search?q=${word}`, { token: user.token });
}

/** All routes for documents, read from the API description. */
async function documentRoutes() {
  const { paths } = await (await request(server, 'GET', '/docs-json')).json();
  return Object.entries(paths).flatMap(([path, methods]) => {
    const route = path.replace(/^\/api/, '');
    if (!route.startsWith('/v1/document')) return [];
    return Object.keys(methods).map((method) => ({ method: method.toUpperCase(), route }));
  });
}

async function assertUntouched(owner, document, expected) {
  assert.deepEqual(await getDocument(owner, document.id), expected);
  for (const [part, content] of [
    ['file', document.content],
    ['archive', `archive ${document.word}`],
    ['thumbnail', `thumbnail ${document.word}`],
  ]) {
    const response = await request(server, 'GET', `/v1/document/${document.id}/${part}`, {
      token: owner.token,
    });
    assert.equal(response.status, 200, part);
    assert.equal(await response.text(), content, part);
  }
}

describe('documents of another user', () => {
  // Reads the routes from the API description, so new ones are tested as well.
  for (const [role, getUser] of [
    ['a user', () => bob],
    ['an administrator', () => admin],
  ]) {
    // The routes for the trash answer 404 for every document outside of it, so
    // only a document in the trash shows that they check the owner.
    for (const inTrash of [false, true]) {
      const place = inTrash ? 'in the trash' : 'in the library';
      test(`${role} cannot open, change or delete them ${place}`, async (t) => {
        const document = await createProcessedDocument(ada);
        const expected = await getDocument(ada, document.id);
        if (inTrash) await moveToTrash(ada, document.id);
        const routes = (await documentRoutes()).filter(({ route }) => route.includes('{id}'));
        assert.ok(routes.length >= 8, 'the API description lists the document routes');

        for (const { method, route } of routes) {
          await t.test(`${method} ${route}`, async () => {
            const response = await request(server, method, route.replace('{id}', document.id), {
              token: getUser().token,
              json: BODIES[`${method} ${route}`],
            });
            // Not 403, which would confirm that the document exists.
            assert.equal(response.status, 404);
            assert.ok(!(await response.text()).includes(document.word));
          });
        }

        if (inTrash) {
          assert.ok(!(await listIds(getUser(), '/v1/document/trash')).includes(document.id));
          assert.ok((await listIds(ada, '/v1/document/trash')).includes(document.id));
          const path = `/v1/document/trash/${document.id}/restore`;
          assert.equal((await request(server, 'POST', path, { token: ada.token })).status, 204);
        }
        await assertUntouched(ada, document, expected);
      });
    }
  }

  test('do not appear in the list or the search', async () => {
    const document = await createProcessedDocument(ada);

    assert.ok((await listIds(ada)).includes(document.id));
    assert.ok(!(await listIds(bob)).includes(document.id));

    const found = await search(ada, document.word);
    assert.equal(found.status, 200);
    assert.deepEqual(
      (await found.json()).map(({ id }) => id),
      [document.id],
    );
    assert.equal((await search(bob, document.word)).status, 404);
  });

  test('are not revealed by uploading the same file', async () => {
    const document = await createProcessedDocument(ada);
    const expected = await getDocument(ada, document.id);
    const checksum = createHash('sha1').update(document.content).digest('hex');
    const headers = { 'x-arcivo-checksum': checksum };

    const copy = await upload(bob, 'kopie.txt', document.content, headers);
    assert.equal(copy.status, 'created');
    assert.notEqual(copy.id, document.id);
    assert.deepEqual(await upload(bob, 'kopie.txt', document.content, headers), {
      status: 'duplicate',
      id: copy.id,
    });

    // Deleting the copy must not remove the files of the original.
    await moveToTrash(bob, copy.id);
    const deleted = await request(server, 'DELETE', `/v1/document/trash/${copy.id}`, {
      token: bob.token,
    });
    assert.equal(deleted.status, 204);
    await assertUntouched(ada, document, expected);
  });
});

test('no document route works without a login', async (t) => {
  const document = await createProcessedDocument(ada);
  const expected = await getDocument(ada, document.id);

  for (const { method, route } of await documentRoutes()) {
    await t.test(`${method} ${route}`, async () => {
      const path = route.replace('{id}', document.id);
      assert.equal((await request(server, method, path)).status, 401);
      assert.equal((await request(server, method, path, { token: 'invalid' })).status, 401);
    });
  }

  await assertUntouched(ada, document, expected);
});

test('owners can change their own documents and move them to the trash', async () => {
  const { id } = await createProcessedDocument(ada);

  const original = await getDocument(ada, id);

  const renamed = await request(server, 'PATCH', `/v1/document/${id}`, {
    token: ada.token,
    json: { title: ' Mietvertrag ' },
  });
  assert.equal(renamed.status, 200);
  assert.deepEqual(await getDocument(ada, id), { ...original, title: 'Mietvertrag' });

  // The owner and the original file data are not fields that can be changed.
  for (const json of [
    { ownerId: bob.id },
    { name: 'mietvertrag.txt' },
    { fileCreatedAt: '2020-01-01T00:00:00.000Z' },
  ]) {
    const response = await request(server, 'PATCH', `/v1/document/${id}`, {
      token: ada.token,
      json,
    });
    assert.equal(response.status, 400, JSON.stringify(json));
  }

  await moveToTrash(ada, id);
  assert.ok(!(await listIds(ada)).includes(id));
});
