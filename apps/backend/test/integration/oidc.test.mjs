import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { createBrowser } from './browser.mjs';
import { CLIENT, startOidcProvider } from './oidc-provider.mjs';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

const LOGIN = '/api/v1/auth/providers/oidc/login';

let server;
let provider;
let admin;

before(async () => {
  provider = await startOidcProvider();
  server = await startServer();
  admin = { token: await logIn(server, ADMIN) };
});
after(async () => {
  provider?.stop();
  await server?.stop();
});

async function changeSettings(changes, expectedStatus = 200) {
  const response = await request(server, 'PATCH', '/v1/settings', {
    token: admin.token,
    json: { changes },
  });
  const body = await response.json();
  assert.equal(response.status, expectedStatus, JSON.stringify(body));
  return body;
}

async function currentUser(token) {
  const response = await request(server, 'GET', '/v1/users/me', { token });
  assert.equal(response.status, 200);
  return await response.json();
}

function newPerson(claims) {
  const id = randomUUID();
  return { sub: id, email: `${id}@example.com`, name: 'Grace Hopper', ...claims };
}

/** Starts linking as a logged-in user and returns the page where it ends. */
async function link(browser, token) {
  const response = await browser.open('/api/v1/auth/providers/oidc/link', {
    method: 'POST',
    token,
  });
  assert.equal(response.status, 200);
  return await browser.follow((await response.json()).url);
}

beforeEach(async () => {
  Object.assign(provider, { person: newPerson(), deny: false, tamper: null, forge: false });
  await changeSettings({
    'general.publicUrl': server.origin,
    'auth.passwordLoginEnabled': null,
    'auth.oidc.enabled': true,
    'auth.oidc.name': 'Test-ID',
    'auth.oidc.issuerUrl': provider.issuer,
    'auth.oidc.clientId': CLIENT.id,
    'auth.oidc.clientSecret': CLIENT.secret,
    'auth.oidc.autoRegister': true,
    'auth.oidc.syncAdmins': null,
    'auth.oidc.adminGroup': null,
  });
});

test('creates an account and stays logged in until the logout', async () => {
  const browser = createBrowser(server);
  assert.equal(await browser.follow(LOGIN), '/');

  const user = await currentUser(await browser.accessToken());
  assert.equal(user.email, provider.person.email);
  assert.equal(user.displayName, 'Grace Hopper');
  assert.equal(user.isAdmin, false);
  assert.equal(user.hasPassword, false);
  assert.deepEqual(user.identityProviders, ['oidc']);

  // The same person gets the same account, even with a new email address.
  provider.person = { ...provider.person, email: `new-${provider.person.email}` };
  const phone = createBrowser(server);
  await phone.follow(LOGIN);
  assert.equal((await currentUser(await phone.accessToken())).id, user.id);

  const { line } = browser.cookies.get('arcivo_session');
  assert.match(line, /HttpOnly/);
  assert.match(line, /SameSite=Strict/);
  const stolen = new Map(browser.cookies);
  assert.equal((await browser.open('/api/v1/auth/logout', { method: 'POST' })).status, 204);
  assert.equal(browser.cookies.size, 0);
  // The session ends on the server, not only in this browser.
  stolen.forEach((cookie, name) => browser.cookies.set(name, cookie));
  assert.equal(await browser.accessToken(), null);
  assert.ok(await phone.accessToken());
});

test('shows the picture of the provider, which nobody can change in Arcivo', async () => {
  const pictureUrl = 'https://id.example.com/grace.png';
  provider.person = newPerson({ picture: pictureUrl });
  const browser = createBrowser(server);
  await browser.follow(LOGIN);
  const token = await browser.accessToken();
  const user = await currentUser(token);
  assert.equal(user.pictureUrl, pictureUrl);

  const response = await request(server, 'PATCH', `/v1/users/${user.id}`, {
    token,
    json: { pictureUrl: 'https://example.com/other.png' },
  });
  assert.equal(response.status, 400);

  // Each login brings the current picture, also if there is none anymore.
  provider.person = { ...provider.person, picture: `${pictureUrl}?v=2` };
  await browser.follow(LOGIN);
  assert.equal((await currentUser(token)).pictureUrl, `${pictureUrl}?v=2`);
  provider.person = { ...provider.person, picture: undefined };
  await browser.follow(LOGIN);
  assert.equal((await currentUser(token)).pictureUrl, null);

  // Local accounts get it with the link and lose it again without.
  provider.person = newPerson({ picture: pictureUrl });
  const ada = await createUser(server, admin.token, 'Ada');
  assert.equal((await currentUser(ada.token)).pictureUrl, null);
  await link(createBrowser(server), ada.token);
  assert.equal((await currentUser(ada.token)).pictureUrl, pictureUrl);
  const identities = await request(server, 'GET', '/v1/auth/identities', { token: ada.token });
  const [{ id }] = await identities.json();
  await request(server, 'DELETE', `/v1/auth/identities/${id}`, { token: ada.token });
  assert.equal((await currentUser(ada.token)).pictureUrl, null);
});

test('the login page shows the provider only while it is turned on', async () => {
  const options = async () => await (await request(server, 'GET', '/v1/auth/providers')).json();

  assert.deepEqual(await options(), {
    passwordLoginEnabled: true,
    redirectProviders: [{ id: 'oidc', name: 'Test-ID' }],
  });
  await changeSettings({ 'auth.oidc.enabled': false });
  assert.deepEqual((await options()).redirectProviders, []);
  assert.equal(await createBrowser(server).follow(LOGIN), '/login/?error=provider_failed');
});

test('does not take over an account with the same email address', async () => {
  const ada = await createUser(server, admin.token, 'Ada');
  provider.person = newPerson({ email: ada.email.toUpperCase() });

  const browser = createBrowser(server);
  assert.equal(await browser.follow(LOGIN), '/login/?error=account_exists');
  assert.equal(await browser.accessToken(), null);

  // After linking it once with the password, the login works.
  assert.equal(await link(browser, ada.token), '/account/?linked=oidc');
  assert.equal(await browser.follow(LOGIN), '/');
  assert.equal((await currentUser(await browser.accessToken())).id, ada.id);
});

test('linked accounts belong to one user and can be removed', async () => {
  const ada = await createUser(server, admin.token, 'Ada');
  const bob = await createUser(server, admin.token, 'Bob');
  const browser = createBrowser(server);
  await link(browser, ada.token);
  assert.equal(await link(browser, bob.token), '/account/?error=already_linked');

  const identities = async (user) =>
    await (await request(server, 'GET', '/v1/auth/identities', { token: user.token })).json();
  const [identity] = await identities(ada);
  assert.equal(identity.label, provider.person.email);
  assert.deepEqual(await identities(bob), []);

  const users = await (await request(server, 'GET', '/v1/users', { token: admin.token })).json();
  const logins = ({ id }) => {
    const { hasPassword, identityProviders } = users.find((user) => user.id === id);
    return { hasPassword, identityProviders };
  };
  assert.deepEqual(logins(ada), { hasPassword: true, identityProviders: ['oidc'] });
  assert.deepEqual(logins(bob), { hasPassword: true, identityProviders: [] });

  const path = `/v1/auth/identities/${identity.id}`;
  assert.equal((await request(server, 'DELETE', path, { token: bob.token })).status, 404);
  assert.equal((await request(server, 'DELETE', path, { token: ada.token })).status, 204);
  assert.deepEqual(await identities(ada), []);
  assert.deepEqual((await currentUser(ada.token)).identityProviders, []);
});

test('users without a password cannot remove their only login', async () => {
  const browser = createBrowser(server);
  await browser.follow(LOGIN);
  const token = await browser.accessToken();
  const [{ id }] = await (await request(server, 'GET', '/v1/auth/identities', { token })).json();

  const response = await request(server, 'DELETE', `/v1/auth/identities/${id}`, { token });
  assert.equal(response.status, 409);
});

test('creates no accounts while registration is turned off', async () => {
  await changeSettings({ 'auth.oidc.autoRegister': false });
  assert.equal(await createBrowser(server).follow(LOGIN), '/login/?error=not_registered');
});

test('the admin group decides about the role', async () => {
  await changeSettings({ 'auth.oidc.adminGroup': 'arcivo-admins' });
  provider.person = newPerson({ groups: ['arcivo-admins'] });
  const browser = createBrowser(server);
  await browser.follow(LOGIN);
  const token = await browser.accessToken();
  assert.equal((await currentUser(token)).isAdmin, true);
  assert.equal((await request(server, 'GET', '/v1/settings', { token })).status, 200);

  provider.person = { ...provider.person, groups: [] };
  await browser.follow(LOGIN);
  assert.equal((await currentUser(token)).isAdmin, false);
  assert.equal((await request(server, 'GET', '/v1/settings', { token })).status, 403);
});

test('administrators are set in Arcivo unless the provider decides', async () => {
  provider.person = newPerson({ groups: ['arcivo-admins'] });
  const browser = createBrowser(server);
  await browser.follow(LOGIN);
  const { id, adminManagedBy } = await currentUser(await browser.accessToken());
  assert.equal(adminManagedBy, null);
  const setAdmin = async (isAdmin, userId = id) =>
    (
      await request(server, 'PATCH', `/v1/users/${userId}`, {
        token: admin.token,
        json: { isAdmin },
      })
    ).status;
  const isAdmin = async () => (await currentUser(await browser.accessToken())).isAdmin;

  // A saved group has no effect while the option is off.
  await changeSettings({ 'auth.oidc.syncAdmins': false, 'auth.oidc.adminGroup': 'arcivo-admins' });
  await browser.follow(LOGIN);
  assert.equal(await isAdmin(), false);
  provider.person = { ...provider.person, groups: [] };
  assert.equal(await setAdmin(true), 200);
  await browser.follow(LOGIN);
  assert.equal(await isAdmin(), true);

  await changeSettings({ 'auth.oidc.syncAdmins': true });
  assert.equal((await currentUser(await browser.accessToken())).adminManagedBy, 'oidc');
  assert.equal(await setAdmin(false), 409);
  await browser.follow(LOGIN);
  assert.equal(await isAdmin(), false);
  assert.equal(await setAdmin(true), 409);

  // The provider never decides about users without a linked account.
  const local = await createUser(server, admin.token, 'Local');
  assert.equal(await setAdmin(true, local.id), 200);
  assert.equal(await setAdmin(false, local.id), 200);

  const { settings } = await changeSettings({ 'auth.oidc.adminGroup': '' }, 400);
  assert.deepEqual(settings, { 'auth.oidc.adminGroup': 'required' });
});

test('an unknown group changes no role, and one administrator with a password stays', async () => {
  await changeSettings({ 'auth.oidc.adminGroup': 'arcivo-admins' });
  provider.person = newPerson({ groups: ['arcivo-admins'] });
  const browser = createBrowser(server);
  await browser.follow(LOGIN);
  const token = await browser.accessToken();

  const { groups: _, ...withoutGroups } = provider.person;
  provider.person = withoutGroups;
  await browser.follow(LOGIN);
  assert.equal((await currentUser(token)).isAdmin, true);
  assert.match(server.output(), /sent no "groups" claim/);

  // The new administrator has no password, so could not replace the first one.
  const first = await currentUser(admin.token);
  const response = await request(server, 'PATCH', `/v1/users/${first.id}`, {
    token,
    json: { isAdmin: false },
  });
  assert.equal(response.status, 409);
  provider.person = newPerson({ groups: [] });
  const linked = createBrowser(server);
  assert.equal(await link(linked, admin.token), '/account/?linked=oidc');
  await linked.follow(LOGIN);
  assert.equal((await currentUser(admin.token)).isAdmin, true);
});

test('a form on another website cannot log anybody in', async () => {
  for (const type of ['application/x-www-form-urlencoded', 'text/plain']) {
    const response = await request(server, 'POST', '/v1/auth/login', {
      headers: { 'Content-Type': type },
      body: type.startsWith('text') ? JSON.stringify(ADMIN) : new URLSearchParams(ADMIN).toString(),
    });
    assert.equal(response.status, 400);
    assert.deepEqual(response.headers.getSetCookie(), []);
  }
});

describe('rejects', () => {
  async function expectError(code, prepare) {
    prepare?.();
    const browser = createBrowser(server);
    assert.equal(await browser.follow(LOGIN), `/login/?error=${code}`);
    assert.equal(await browser.accessToken(), null);
  }

  test('a cancelled login', () => expectError('denied', () => (provider.deny = true)));
  test('a token with a wrong signature', () =>
    expectError('provider_failed', () => (provider.forge = true)));
  for (const [name, claims] of [
    ['of another login', { nonce: 'other' }],
    ['for another application', { aud: 'other' }],
    ['of another issuer', { iss: 'https://evil.example.com' }],
    ['that has expired', { exp: 1 }],
    ['for another person than the profile', { sub: 'somebody-else' }],
  ]) {
    test(`a token ${name}`, () => expectError('provider_failed', () => (provider.tamper = claims)));
  }
  test('a person without an email address', () =>
    expectError('email_missing', () => (provider.person = { sub: randomUUID() })));

  test('an answer that belongs to another browser', async () => {
    // The attacker logs in, but sends the last address to somebody else.
    const attacker = createBrowser(server);
    const start = await attacker.open(LOGIN);
    const answer = await attacker.open(start.headers.get('location'));
    const callback = answer.headers.get('location');

    const victim = createBrowser(server);
    assert.equal(await victim.follow(callback), '/login/?error=expired');
    // Also while the victim is logging in.
    await victim.open(LOGIN);
    assert.equal(await victim.follow(callback), '/login/?error=provider_failed');
    assert.equal(await victim.accessToken(), null);
  });

  test('a wrong client secret', async () => {
    await changeSettings({ 'auth.oidc.clientSecret': 'wrong' });
    await expectError('provider_failed');
    assert.ok(!server.output().includes(CLIENT.secret));
  });

  test('unknown providers', async () => {
    const path = '/v1/auth/providers/password/login';
    const response = await fetch(`${server.baseUrl}${path}`, {
      redirect: 'manual',
      headers: { Host: new URL(server.origin).host },
    });
    assert.equal(response.headers.get('location'), '/login/?error=provider_failed');
  });
});

test('starts at the public address, because the provider returns there', async () => {
  const publicUrl = 'https://arcivo.example.com';
  await changeSettings({ 'general.publicUrl': publicUrl });
  const browser = createBrowser(server);

  const response = await browser.open(LOGIN);
  assert.equal(response.headers.get('location'), `${publicUrl}${LOGIN}?redirected=1`);

  // Behind a proxy that changes the host name this must not go in circles.
  const next = await browser.open(`${LOGIN}?redirected=1`);
  const target = new URL(next.headers.get('location'));
  assert.equal(target.origin, provider.issuer);
  assert.equal(
    target.searchParams.get('redirect_uri'),
    `${publicUrl}/api/v1/auth/providers/oidc/callback`,
  );
});

test('password login can be turned off, except for administrators', async () => {
  const ada = await createUser(server, admin.token, 'Ada');
  await changeSettings({ 'auth.passwordLoginEnabled': false });

  const attempt = async ({ email, password }) =>
    (await request(server, 'POST', '/v1/auth/login', { json: { email, password } })).status;
  assert.equal(await attempt(ada), 403);
  assert.equal(await attempt({ ...ada, password: 'wrong-password' }), 401);
  assert.equal(await attempt(ADMIN), 200);

  // Otherwise nobody else could log in anymore.
  const { settings } = await changeSettings({ 'auth.oidc.enabled': false }, 400);
  assert.deepEqual(settings, { 'auth.passwordLoginEnabled': 'required' });
});

test('checks the connection without saving', async () => {
  const check = async (changes) => {
    const response = await request(server, 'POST', '/v1/auth/providers/oidc/test', {
      token: admin.token,
      json: { changes },
    });
    assert.equal(response.status, 200);
    return await response.json();
  };

  assert.deepEqual(await check({}), { ok: true, message: null });
  const failed = await check({ 'auth.oidc.issuerUrl': 'http://127.0.0.1:45871' });
  assert.equal(failed.ok, false);
  assert.match(failed.message, /ECONNREFUSED/);
  assert.equal(await createBrowser(server).follow(LOGIN), '/');
});
