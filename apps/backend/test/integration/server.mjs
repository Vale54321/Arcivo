import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';

const MAIN = resolve(import.meta.dirname, '../../dist/main.js');
const START_TIMEOUT_MS = 60_000;

// The administrator that the database migrations create.
export const ADMIN = { email: 'admin@example.com', password: 'changeme' };

/**
 * Starts the built backend like in production, on a free port. `environment` can
 * be a function, for values that contain the address of the backend.
 */
export async function startServer(environment = {}) {
  const database = {
    host: '127.0.0.1',
    port: Number(process.env.TEST_DB_PORT),
    user: 'arcivo',
    password: 'integration-only-password',
    database: 'arcivo',
  };
  const directory = await mkdtemp(join(tmpdir(), 'arcivo-integration-'));
  const storageRoot = join(directory, 'library');
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;

  // The backend refuses to start without Poppler, but these tests never get as
  // far as using it. An empty stand-in saves installing it.
  const binaries = join(directory, 'bin');
  await mkdir(binaries);
  await writeFile(join(binaries, 'pdfinfo'), '', { mode: 0o755 });

  const child = spawn(process.execPath, [MAIN], {
    // Outside the repository, so that no local .env file is loaded.
    cwd: directory,
    // The names without ARCIVO_ are deprecated, but have to keep working.
    env: {
      PATH: `${process.env.PATH}:${binaries}`,
      NODE_ENV: 'production',
      PORT: String(port),
      DB_HOST: database.host,
      DB_PORT: String(database.port),
      DB_PASSWORD: database.password,
      REDIS_HOST: '127.0.0.1',
      REDIS_PORT: process.env.TEST_REDIS_PORT,
      // Nothing listens there. The conversion is covered by the E2E tests.
      GOTENBERG_URL: 'http://127.0.0.1:1',
      JWT_SECRET: 'integration-only-secret-that-protects-nothing',
      STORAGE_ROOT: storageRoot,
      ...(typeof environment === 'function' ? environment(origin) : environment),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));

  const baseUrl = `${origin}/api`;
  const db = new pg.Pool(database);

  async function stop() {
    await db.end();
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await once(child, 'exit');
    }
    await rm(directory, { recursive: true, force: true });
  }

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!(await fetch(`${baseUrl}/docs-json`).catch(() => null))?.ok) {
    if (child.exitCode !== null || child.signalCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error(`The backend did not start:\n${output}`);
    }
    await delay(200);
  }

  return { origin, baseUrl, db, storageRoot, stop, output: () => output };
}

/** Sends an API request. `json` is a shortcut for a JSON body. */
export async function request(server, method, path, { token, json, headers, body } = {}) {
  return await fetch(`${server.baseUrl}${path}`, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(json && { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: json ? JSON.stringify(json) : body,
  });
}

export async function logIn(server, { email, password }) {
  const response = await request(server, 'POST', '/v1/auth/login', { json: { email, password } });
  if (!response.ok) throw new Error(`Login of ${email} failed with ${response.status}`);
  return (await response.json()).accessToken;
}

/** Creates a user with a unique email address and logs in. */
export async function createUser(server, adminToken, displayName) {
  const credentials = {
    email: `${displayName.toLowerCase()}-${crypto.randomUUID()}@example.com`,
    password: crypto.randomUUID(),
  };
  const response = await request(server, 'POST', '/v1/users', {
    token: adminToken,
    json: { ...credentials, displayName },
  });
  if (!response.ok) throw new Error(`Creating ${displayName} failed with ${response.status}`);
  const { id } = await response.json();
  return { id, ...credentials, token: await logIn(server, credentials) };
}

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  server.close();
  await once(server, 'close');
  return port;
}
