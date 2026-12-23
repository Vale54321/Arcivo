# Arcivo

Self-hosted document management system. Users upload documents, the backend converts them to PDF/A,
creates thumbnails and extracts text for search. Setup details are in `Readme.md`.

## Layout

npm workspaces, orchestrated by Nx. Node.js 24.

| Path                 | What it is                                                                  |
| -------------------- | --------------------------------------------------------------------------- |
| `apps/backend`       | NestJS 11 API: Kysely on PostgreSQL, BullMQ on Valkey, Gotenberg, Poppler   |
| `apps/frontend`      | SvelteKit 2 / Svelte 5 static SPA, Tailwind CSS 4                           |
| `apps/e2e`           | Playwright tests against the production image                               |
| `libs/api-contracts` | Zod schemas and types for requests, responses and events, used by both apps |
| `libs/ui-components` | Shared Svelte components (`src`) and a playground that shows them           |

In production the backend serves the built frontend from its `client` directory.

## Commands

Run from the repository root.

```sh
npm ci                                            # install all workspaces
docker compose up -d database redis gotenberg     # supporting services
npm run dev                                       # backend :3000, frontend :5173, playground :6006
npm run build
npm run lint
npx nx run-many -t check                          # type checks
npx nx run backend:test                           # unit tests of one project
npx nx run backend:test:database                  # backend with real PostgreSQL and Valkey
npm run e2e -- login.spec.ts --project=chromium   # one end-to-end file in one browser
npx oxfmt --write <files>                         # format the files you changed
```

- Name the services when starting Compose. A plain `docker compose up -d` also starts a `backend`
  container on port 3000, which collides with the natively running backend.
- Local config: root `.env` (see `.env.example`) and `apps/frontend/.env` (see its `.env.example`).
  Frontend build and check need `PUBLIC_API_BASE_URL`; CI uses `/api`.
- Backend tests import the compiled `libs/api-contracts/dist`. After a fresh install or a contract
  change, run `npx nx run @arcivo/api-contracts:build` first.
- To run a single backend test: `cd apps/backend && npx jest <pattern>`.

## Testing

Match the testing to the size and risk of the change, and keep the work moving. CI runs the full test
suite and the end-to-end tests in all browsers on every pull request, so do not repeat that locally.

| Change                                                     | Check locally before the pull request                                              |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Docs, comments, text, other tiny edits                     | Nothing beyond formatting; do not start the app                                    |
| Normal code change                                         | Build, lint and check the affected projects, run their tests that cover the change |
| Visible or risky (UI, auth, migrations, document pipeline) | The same, and try the change briefly in the running app, usually in one browser    |

- Test in another browser only if the change or bug is specific to it, e.g. a Safari fix in WebKit.
- Add tests for new behavior and fixed bugs, but not for every small edit.
- Do not rerun checks that passed unless the code they cover has changed since.
- If CI fails, reproduce only the failing test locally.
- Say briefly in the pull request what you did not check locally.

## Backend conventions

- One folder per feature in `src/`, with controller, service, repository and module. Controllers
  handle HTTP, services hold the logic, and only repositories query the database.
- Imports from other folders are relative to `src`, e.g. `import { JobService } from 'jobs/job.service'`.
- Validate every body, query and param with `ZodValidationPipe` and a schema from
  `@arcivo/api-contracts`. Do not add DTO classes.
- Routes live under `/api/v1`. Document them with the Swagger decorators; the docs are at `/api/docs`.
- There is no global auth guard. Protect each new controller with `@UseGuards(JwtAuthGuard)`, and use
  `@ApiAdminOnly()` or `@ApiAdminOrSelf()` for restricted routes.
- Documents belong to a user. In user-facing code always filter by owner, e.g.
  `findByIdForOwner`. The unscoped `findById` is for background jobs.
- A new server setting goes into the catalog in `libs/api-contracts/src/settings.ts`, with its texts in
  the frontend's `setting-texts.ts`. It then has an `ARCIVO_` variable, is stored and appears on the
  settings page. Read it with `SettingsService.get()` each time, because it can change at runtime.
  Only what is needed before the database is available goes into `src/config/config.schema.ts`.
- A new way to log in is a class in `src/auth/providers`; see `auth-provider.interface.ts`.
- Tests are `*.spec.ts` files in the feature's `tests/` folder.

### Database

- Code uses camelCase, the database uses snake_case. Kysely's `CamelCasePlugin` translates queries.
- Migrations are in `src/database/migrations/YYYY_MM_DD_name.ts` and run automatically at startup.
  They run without plugins, so write snake_case column names there.
- Never edit a migration that is already on `main`; add a new one. Update `database.types.ts` with it.

### Document pipeline

Upload → `gotenberg-conversion` job (PDF/A) → `thumbnail-processing` and `text-extraction` jobs.
Jobs carry only the document ID, and processors are in `src/jobs/processors`. Files are stored through
`StorageService` in the buckets `upload`, `archive` and `thumbs` under `ARCIVO_STORAGE_ROOT` (default:
`data/library` in the repository root). The frontend learns about finished thumbnails through
server-sent events from `EventService`.

## Frontend conventions

- Use Svelte 5 runes (`$state`, `$derived`, `$props`) and snippets.
- All HTTP calls go through `ArcivoApi` in `src/lib/api/client.ts`, which parses responses with the
  contract schemas.
- Use components from `@arcivo/ui-components` before building new ones. App-specific components go
  into `src/lib/components`.
- The app is a static build without a server, so do not add server routes or server `load` functions.
- Style with Tailwind and support light and dark mode (`dark:` variants). Icons come from
  `@lucide/svelte`.

## Shared libraries

- An API change starts in `libs/api-contracts`, then backend and frontend follow in the same change.
- A new UI component needs an export in `libs/ui-components/src/index.ts` and a showcase in
  `playground/src/lib/components`, registered in `playground/src/lib/shared/components.ts`.

## Git

- The repository is on Forgejo (`git.heiserer.de`), not GitHub, so `gh` does not work here. CI is in
  `.forgejo/workflows`.
- Work on a branch such as `feat/<topic>` and merge into `main` through a pull request.
- Keep the history of `main` linear, without merge commits. Update a branch only with
  `git rebase origin/main` and `git push --force-with-lease`, or with `style=rebase` in the Forgejo API,
  never by merging `main` or another branch into it. Forgejo's rebase merge keeps merge commits when the
  branch is already up to date, so `git log --merges origin/main..HEAD` must be empty before merging.
- Commit messages follow Conventional Commits, e.g. `feat(backend): add document tags`.
- Pushing any branch that changes the apps or libs also publishes a container image for that branch.
- Never commit `.env` files, secrets or anything from `data/`.
