import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

let server;
let adminToken;
let ada;
let bob;

before(async () => {
  server = await startServer();
  adminToken = await logIn(server, ADMIN);
  ada = await createUser(server, adminToken, 'Ada');
  bob = await createUser(server, adminToken, 'Bob');
});
after(() => server?.stop());

async function getUser(id) {
  const response = await request(server, 'GET', `/v1/users/${id}`, { token: adminToken });
  assert.equal(response.status, 200);
  return await response.json();
}

test('users cannot see or change other accounts', async () => {
  const expected = await getUser(ada.id);
  const attempts = [
    ['GET', '/v1/users'],
    ['POST', '/v1/users', { email: 'x@example.com', displayName: 'X', password: 'password-x' }],
    ['GET', `/v1/users/${ada.id}`],
    ['PATCH', `/v1/users/${ada.id}`, { displayName: 'Taken over' }],
    ['PATCH', `/v1/users/${ada.id}/password`, { password: 'taken-over' }],
  ];

  for (const [method, path, json] of attempts) {
    const response = await request(server, method, path, { token: bob.token, json });
    assert.equal(response.status, 403, `${method} ${path}`);
  }

  assert.deepEqual(await getUser(ada.id), expected);
  await logIn(server, ada);
});

test('users can rename themselves but not become administrators', async () => {
  const path = `/v1/users/${bob.id}`;

  const renamed = await request(server, 'PATCH', path, {
    token: bob.token,
    json: { displayName: 'Robert' },
  });
  assert.equal(renamed.status, 200);

  const promoted = await request(server, 'PATCH', path, {
    token: bob.token,
    json: { isAdmin: true },
  });
  assert.equal(promoted.status, 403);

  const { displayName, isAdmin } = await getUser(bob.id);
  assert.deepEqual({ displayName, isAdmin }, { displayName: 'Robert', isAdmin: false });
});

test('an email address can only be used once, in any spelling', async () => {
  const response = await request(server, 'POST', '/v1/users', {
    token: adminToken,
    json: { email: ada.email.toUpperCase(), displayName: 'Ada 2', password: 'password-2' },
  });
  assert.equal(response.status, 409);
});

test('the last administrator cannot be removed', async () => {
  const { id } = await (await request(server, 'GET', '/v1/users/me', { token: adminToken })).json();

  const response = await request(server, 'PATCH', `/v1/users/${id}`, {
    token: adminToken,
    json: { isAdmin: false },
  });
  assert.equal(response.status, 409);
  assert.equal((await getUser(id)).isAdmin, true);
});
