# Arcivo

Arcivo is a self-hosted document management system inspired by Immich. It uses
a NestJS backend, a SvelteKit frontend, PostgreSQL, Valkey, and Gotenberg.

## Development setup (Linux or WSL)

The backend runs directly in Node.js. Docker Compose only starts the supporting
services.

### Dependencies

- Node.js 24 and npm
- Docker Engine with the Docker Compose plugin, or Docker Desktop with WSL
  integration enabled
- Poppler command-line tools and data files

On Debian, Ubuntu, or an Ubuntu WSL distribution, install the native backend
packages with:

```sh
sudo apt update
sudo apt install poppler-utils poppler-data
```

Install Node.js 24 using your preferred Node version manager or distribution,
then verify the required tools:

```sh
node --version
npm --version
docker compose version
pdftotext -v
```

Run all commands below inside the Linux/WSL environment. When using WSL,
keeping the repository in the WSL filesystem gives file watching better
performance than working under `/mnt/c`.

### 1. Configure the environment

Create a `.env` file in the project root:

```env
DB_PASSWORD=<PASSWORD>
JWT_SECRET=<generate-with-openssl-rand-base64-48>
# Optional: automatically sign in as admin@example.com during local development.
DEV_AUTO_AUTH_DEFAULT_ADMIN=true
```

`JWT_SECRET` must be a unique random value with at least 32 characters. The
backend loads this root `.env` file when started from the `backend` directory.

Development defaults connect to PostgreSQL and Valkey on `localhost` and to
Gotenberg at `http://localhost:3001`. These can be overridden with `DB_HOST`,
`DB_PORT`, `REDIS_HOST`, `REDIS_PORT`, and `GOTENBERG_URL` in `.env`.

`DEV_AUTO_AUTH_DEFAULT_ADMIN` is disabled by default. Enable it only for local
development to automatically sign in as the seeded `admin@example.com` account.
It is unavailable when the backend runs with `NODE_ENV=production`.

Deleted documents stay in the trash for `TRASH_RETENTION_DAYS` days (default:
`30`) before they are deleted permanently. Set it to `0` to keep them until they
are deleted manually. The setting also applies to production deployments.

### 2. Start the supporting services

```sh
docker compose up -d
```

This starts:

| Service    | Image                   | Host port |
| ---------- | ----------------------- | --------- |
| PostgreSQL | `postgres:16`           | `5432`    |
| Valkey     | `valkey/valkey:9`       | `6379`    |
| Gotenberg  | `gotenberg/gotenberg:8` | `3001`    |

Check their status or logs with:

```sh
docker compose ps
docker compose logs -f
```

### 3. Run the backend natively

```sh
cd apps/backend
npm ci
npm run start:dev
```

The API is available at `http://localhost:3000/api`, and nodemon restarts it
when backend source files change. Database migrations run automatically during
startup. Uploaded and generated files are written to `apps/backend/library` and
temporary uploads to `apps/backend/temp`; both directories are ignored by Git.

The initial migration creates a development administrator:

- Email: `admin@example.com`
- Password: `changeme`

Change this password before using the account outside local development.

### 4. Run the frontend (optional)

In another terminal:

```sh
cd apps/frontend
cp .env.example .env
npm ci
npm run dev
```

Stop the supporting containers with:

```sh
docker compose down
```

## Unit tests

`npm test` runs the unit tests of all projects, `npm test --workspace frontend`
those of one project. The frontend and the UI components are tested with
Testing Library in jsdom, a simulated browser. Everything that needs a real
browser, database or file conversion belongs in the tests described below.

The tests of the login limit need Valkey and are skipped without it. Set
`TEST_REDIS_PORT` to the port of a local Valkey to run them. In Forgejo, every
pull request runs all of them.

## Integration tests

The tests in `apps/backend/test/integration` start the built backend with real
PostgreSQL and Valkey and send requests to its API. Above all they check that
nobody can open, change or delete documents of another user. Docker is needed:

```sh
npx nx run backend:test:database
```

The document routes are read from the API description, so new routes are tested
without extra work. Only a new route that needs a request body needs an entry in
`BODIES` in `documents.test.mjs`.

## End-to-end tests

The tests in `apps/e2e` use Arcivo like a person would: in Chromium, Firefox and
WebKit (the engine behind Safari), and with the screen size and touch input of
an iPhone and an Android phone. They run against the production image with real
PostgreSQL, Valkey and Gotenberg. Docker, Node.js and `npm ci` in the project
root are all you need:

```sh
npm run e2e                                  # everything
npm run e2e -- login.spec.ts --project=webkit  # one file in one browser
```

The stack from `compose.test.yml` publishes no ports and is removed afterwards,
so it does not touch your development environment. Results are in
`apps/e2e/artifacts`:

- `screenshots`: pictures of the app, also after a successful run
- `report/index.html`: the test report, with traces of failed tests. Open it
  with `npx playwright show-report apps/e2e/artifacts/report`.
- `services.log`: output of the backend and the other services

In Forgejo, every pull request runs these tests in all browsers, so locally the
files that cover your change in one browser are usually enough. The run page offers
`e2e-screenshots` for download, and `e2e-report` if something failed. To add a
picture, call `takeScreenshot(page, 'name')` in a test.

The document tests upload the files in `apps/e2e/fixtures` and wait for the real
conversion. Each of them creates its own user, so they can run at the same time.
Tests of the conversion itself run in Chromium only, because it happens on the
server.

**When a pull request changes the UI, add a few of these screenshots to it as a
comment.** If no test shows the changed page yet, add a `takeScreenshot` call.

## Public website and UI playbook

`apps/website` is the static SvelteKit marketing site for `arcivo.de`. It reuses
the shared `@arcivo/ui-components` library and includes the same document-list
layout as the application with representative document data.

The interactive UI component playbook lives in `libs/ui-components/playground`
and is deployed separately at `playbook.arcivo.de`. The website links to both
the playbook and the protected technical demo at `arcivo.heiserer.de`.

Both are configured as Cloudflare Workers Static Assets projects. After
authenticating Wrangler to the Cloudflare account that manages the `arcivo.de`
zone, deploy them from the repository root:

```sh
npm install
npm run deploy:website
npm run deploy:ui-playbook
```

The source-controlled Wrangler configurations create the `arcivo.de` and
`playbook.arcivo.de` custom domains. Cloudflare must manage the zone, and the
target hostnames must not already have conflicting DNS records. For local
Workers previews, use `npm run dev:worker --workspace @arcivo/website` or
`npm run dev:worker --workspace @arcivo/ui-components` after building.

## Production Compose example

The production backend image is built from `apps/backend/Dockerfile`. Its
runtime image contains Poppler and only production npm dependencies.

```yaml
services:
  backend:
    container_name: arcivo_backend
    image: git.heiserer.de/arcivo/arcivo/backend:latest
    restart: always
    environment:
      NODE_ENV: production
      PORT: 3000
      DB_HOST: database
      DB_PORT: 5432
      DB_PASSWORD: ${DB_PASSWORD}
      DB_USERNAME: arcivo
      DB_DATABASE: arcivo
      REDIS_HOST: redis
      REDIS_PORT: 6379
      GOTENBERG_URL: http://gotenberg:3000
      JWT_SECRET: ${JWT_SECRET}
      # Number of reverse proxies in front of the backend, see below.
      # Warning: use 0 without a proxy. Otherwise clients can bypass the login limit.
      TRUST_PROXY: 1
    volumes:
      - ./data/library:/app/library
      - ./data/temp:/app/temp
    depends_on:
      database:
        condition: service_healthy
      redis:
        condition: service_started
    networks:
      - default
      - converter

  redis:
    container_name: arcivo_redis
    image: valkey/valkey:9
    healthcheck:
      test: redis-cli ping || exit 1
    restart: unless-stopped

  database:
    container_name: arcivo_postgres
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_USER: arcivo
      POSTGRES_DB: arcivo
      POSTGRES_INITDB_ARGS: --data-checksums
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U arcivo -d arcivo']
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  gotenberg:
    image: gotenberg/gotenberg:8
    restart: unless-stopped
    environment:
      API_TIMEOUT: 300s
      CHROMIUM_DENY_PRIVATE_IPS: 'true'
      LIBREOFFICE_DENY_PRIVATE_IPS: 'true'
      API_DISABLE_DOWNLOAD_FROM: 'true'
      WEBHOOK_DISABLE: 'true'
    networks:
      - converter

networks:
  # Only connects the backend and Gotenberg, without internet access.
  converter:
    internal: true
```

### Login rate limit and reverse proxies

After 5 failed logins for one account, or 30 failed logins in total, a client
address is blocked from logging in for up to 15 minutes. The counters are stored
in Valkey.

Behind a reverse proxy, the backend only sees the address of the proxy. Set
`TRUST_PROXY` so that it reads the client address from `X-Forwarded-For`.
Otherwise all users share one limit, and one attacker can block everyone.

- `TRUST_PROXY=1`: number of proxies in front of the backend
- `TRUST_PROXY=172.20.0.0/16`: addresses or subnets of the proxies, separated by
  commas
- `TRUST_PROXY=0` (default): no proxy, ignore the header

Only set it if clients cannot reach the backend directly. Otherwise they can
forge the header and bypass the limit.

### Gotenberg security

Uploaded HTML and Markdown files are rendered by the Chromium browser inside
Gotenberg. By default it loads everything a document references, so an uploaded
file could request internal services or cloud metadata. Keep these protections
in every deployment:

- `CHROMIUM_DENY_PRIVATE_IPS` and `LIBREOFFICE_DENY_PRIVATE_IPS` block requests
  to private, loopback, and link-local addresses. Gotenberg ignores unknown
  settings, so run `docker compose pull gotenberg` to make sure an old cached
  image is not used.
- `API_DISABLE_DOWNLOAD_FROM` and `WEBHOOK_DISABLE` turn off Gotenberg features
  that make outbound requests and that Arcivo does not use.
- The internal `converter` network keeps Gotenberg away from the database,
  Valkey, and the internet. Images that a document loads from the internet are
  therefore missing in the PDF; embedded images still work.
