import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { createBrowser } from './browser.mjs';
import { CLIENT, startOidcProvider } from './oidc-provider.mjs';
import { ADMIN, createUser, logIn, request, startServer } from './server.mjs';

const SECRET = 'very-s3cret-value';

describe('with the settings page', () => {
  let server;
  after(async () => {
    // The other test files use the same database.
    await server?.db.query('DELETE FROM settings');
    await server?.stop();
  });

  test('settings can be changed and are kept after a restart', async () => {
    // The old name still works and is the value until something is saved.
    server = await startServer({ TRASH_RETENTION_DAYS: '14' });
    const token = await logIn(server, ADMIN);
    const read = async (json) => {
      const response = await request(server, json ? 'PATCH' : 'GET', '/v1/settings', {
        token,
        json,
      });
      const text = await response.text();
      assert.equal(response.status, 200, text);
      assert.ok(!text.includes(SECRET));
      return JSON.parse(text);
    };

    const before = await read();
    assert.equal(before.uiConfigDisabled, false);
    assert.deepEqual(before.settings['documents.trashRetentionDays'], {
      value: 14,
      isSet: true,
      source: 'environment',
    });
    assert.deepEqual(
      before.system.find(({ env }) => env === 'ARCIVO_JWT_SECRET'),
      { env: 'ARCIVO_JWT_SECRET', value: null },
    );

    const changed = await read({
      changes: { 'documents.trashRetentionDays': 60, 'auth.oidc.clientSecret': SECRET },
    });
    assert.equal(changed.settings['documents.trashRetentionDays'].source, 'saved');
    const { rows } = await server.db.query(
      "SELECT value FROM settings WHERE key = 'auth.oidc.clientSecret'",
    );
    assert.equal(rows.length, 1);
    assert.ok(!rows[0].value.includes(SECRET));

    await server.stop();
    server = await startServer({ TRASH_RETENTION_DAYS: '14' });
    const after = await read();
    assert.equal(after.settings['documents.trashRetentionDays'].value, 60);
    assert.equal(after.settings['auth.oidc.clientSecret'].isSet, true);
    assert.ok(!server.output().includes(SECRET));
    assert.match(server.output(), /TRASH_RETENTION_DAYS is deprecated/);
  });

  test('changes apply without a restart', async () => {
    const token = await logIn(server, ADMIN);
    const change = async (changes) =>
      assert.equal(
        (await request(server, 'PATCH', '/v1/settings', { token, json: { changes } })).status,
        200,
      );
    const lifetime = async () => {
      const [, payload] = (await logIn(server, ADMIN)).split('.');
      const { iat, exp } = JSON.parse(Buffer.from(payload, 'base64url'));
      return exp - iat;
    };

    assert.equal(await lifetime(), 15 * 60);
    await change({ 'auth.accessTokenTtl': '2h' });
    assert.equal(await lifetime(), 2 * 60 * 60);

    // Only a trusted proxy can say which address the client has.
    const clients = new Set();
    const attempt = async (address) => {
      const response = await request(server, 'POST', '/v1/auth/login', {
        headers: { 'X-Forwarded-For': address },
        json: { email: 'nobody@example.com', password: 'wrong-password' },
      });
      clients.add(response.status);
      return response.status;
    };
    await change({ 'general.trustProxy': '1' });
    for (let i = 0; i < 5; i++) assert.equal(await attempt('203.0.113.1'), 401);
    assert.equal(await attempt('203.0.113.1'), 429);
    assert.equal(await attempt('203.0.113.2'), 401);
    await change({ 'general.trustProxy': '0' });
    assert.equal(await attempt('203.0.113.1'), 401);
  });

  test('only administrators can read or change them', async () => {
    const adminToken = await logIn(server, ADMIN);
    const ada = await createUser(server, adminToken, 'Ada');
    const attempts = [
      ['GET', '/v1/settings'],
      ['PATCH', '/v1/settings', { changes: { 'auth.sessionDays': 1 } }],
      ['POST', '/v1/auth/providers/oidc/test', { changes: {} }],
    ];
    for (const [method, path, json] of attempts) {
      assert.equal((await request(server, method, path, { token: ada.token, json })).status, 403);
      assert.equal((await request(server, method, path, { json })).status, 401);
    }
  });

  test('a new password ends the sessions of the user', async () => {
    const adminToken = await logIn(server, ADMIN);
    const ada = await createUser(server, adminToken, 'Ada');
    const browser = createBrowser(server);
    await browser.open('/api/v1/auth/login', {
      method: 'POST',
      json: { email: ada.email, password: ada.password },
    });
    assert.ok(await browser.accessToken());

    await request(server, 'PATCH', `/v1/users/${ada.id}/password`, {
      token: adminToken,
      json: { password: 'new-password' },
    });
    assert.equal(await browser.accessToken(), null);
  });

  test('a session ends when it was not used for too long', async () => {
    const browser = createBrowser(server);
    await browser.open('/api/v1/auth/login', { method: 'POST', json: ADMIN });
    assert.ok(await browser.accessToken());
    await server.db.query("UPDATE sessions SET expires_at = now() - interval '1 second'");
    assert.equal(await browser.accessToken(), null);
  });
});

describe('with ARCIVO_UI_CONFIG_DISABLED', () => {
  test('everything comes from the environment, including the login', async (t) => {
    const provider = await startOidcProvider();
    t.after(() => provider.stop());
    const server = await startServer((origin) => ({
      ARCIVO_UI_CONFIG_DISABLED: 'true',
      ARCIVO_PUBLIC_URL: origin,
      ARCIVO_TRASH_RETENTION_DAYS: '90',
      ARCIVO_OIDC_ENABLED: 'true',
      ARCIVO_OIDC_NAME: 'Pocket ID',
      ARCIVO_OIDC_ISSUER_URL: provider.issuer,
      ARCIVO_OIDC_CLIENT_ID: CLIENT.id,
      ARCIVO_OIDC_CLIENT_SECRET: CLIENT.secret,
      ARCIVO_OIDC_AUTO_REGISTER: 'true',
    }));
    t.after(() => server.stop());
    const token = await logIn(server, ADMIN);

    // The value that was saved in the first part of this file has no effect.
    const response = await request(server, 'GET', '/v1/settings', { token });
    const text = await response.text();
    assert.ok(!text.includes(CLIENT.secret));
    const { uiConfigDisabled, settings } = JSON.parse(text);
    assert.equal(uiConfigDisabled, true);
    assert.equal(settings['documents.trashRetentionDays'].value, 90);

    const change = await request(server, 'PATCH', '/v1/settings', {
      token,
      json: { changes: { 'documents.trashRetentionDays': 1 } },
    });
    assert.equal(change.status, 409);

    provider.person = { sub: 'env', email: 'env@example.com', name: 'Env' };
    const browser = createBrowser(server);
    assert.equal(await browser.follow('/api/v1/auth/providers/oidc/login'), '/');
    assert.ok(await browser.accessToken());
  });

  for (const [name, environment, expected] of [
    ['an incomplete login', { ARCIVO_OIDC_ENABLED: 'true' }, /ARCIVO_OIDC_ISSUER_URL is required/],
    ['an invalid value', { ARCIVO_AUTH_SESSION_DAYS: 'x' }, /ARCIVO_AUTH_SESSION_DAYS/],
  ]) {
    test(`does not start with ${name}`, async () => {
      await assert.rejects(
        startServer({ ARCIVO_UI_CONFIG_DISABLED: 'true', ...environment }),
        expected,
      );
    });
  }
});
