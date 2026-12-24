const test = require('node:test');
const assert = require('node:assert/strict');
const contracts = require('../dist');

const id = '11111111-1111-4111-8111-111111111111';

test('request contracts accept valid values and reject invalid values', () => {
  assert.equal(
    contracts.createUserRequestSchema.safeParse({
      email: 'ada@example.com',
      displayName: 'Ada',
      password: 'correct horse battery staple',
    }).success,
    true,
  );
  assert.equal(
    contracts.createUserRequestSchema.safeParse({
      email: 'invalid',
      displayName: ' ',
      password: 'short',
    }).success,
    false,
  );
  assert.equal(contracts.updateUserRequestSchema.safeParse({}).success, false);
  assert.deepEqual(contracts.documentSearchQuerySchema.parse({ q: ' invoice ' }), {
    q: 'invoice',
  });
});

test('response contracts distinguish nullable and optional fields', () => {
  const response = {
    id,
    name: 'invoice.pdf',
    title: null,
    documentDate: '2026-07-31',
    tags: [{ id, name: 'Steuer', color: 'blue' }],
    size: 42,
    mimeType: 'application/pdf',
    fileCreatedAt: '2026-08-01T00:00:00.000Z',
    createdAt: '2026-08-02T00:00:00.000Z',
    hasThumbnail: false,
    processingState: 'processing',
    failedSteps: [],
    folderId: null,
    checksum: { type: 'Buffer', data: [0, 255] },
    extension: '.pdf',
    ownerId: id,
    textContent: null,
    notes: null,
    customFields: [{ name: 'Betrag', value: '42 €' }],
  };
  assert.deepEqual(contracts.documentResponseSchema.parse(response), response);
  assert.equal(
    contracts.documentResponseSchema.safeParse({ ...response, textContent: undefined }).success,
    false,
  );
});

test('document metadata is normalized and validated', () => {
  const schema = contracts.updateDocumentRequestSchema;
  assert.deepEqual(schema.parse({ title: '  ', notes: ' a\nb ', tagIds: [id, id] }), {
    title: null,
    notes: 'a\nb',
    tagIds: [id],
  });
  assert.deepEqual(schema.parse({ documentDate: null }), { documentDate: null });

  const nul = String.fromCharCode(0);
  for (const invalid of [
    {},
    { name: 'renamed.pdf' },
    { title: 'two\nlines' },
    { title: `a${nul}b` },
    { title: 'x'.repeat(256) },
    { documentDate: '2026-02-30' },
    { documentDate: '0000-01-01' },
    { documentDate: '2026-08-01T00:00:00Z' },
    { customFields: [{ name: ' ', value: 'x' }] },
  ]) {
    assert.equal(schema.safeParse(invalid).success, false, JSON.stringify(invalid));
  }
  assert.equal(
    contracts.createTagRequestSchema.safeParse({ name: ' ', color: 'blue' }).success,
    false,
  );
  assert.equal(
    contracts.createTagRequestSchema.safeParse({ name: 'Steuer', color: '#fff' }).success,
    false,
  );
});

test('document filters survive the way through a URL', () => {
  const filter = {
    q: 'Strom & Gas, 100%',
    types: ['pdf', 'word'],
    extensions: ['.pdf'],
    tags: [id],
    tagMode: 'any',
    dateFrom: '2026-01-01',
    minSize: 0,
    state: 'ready',
    sort: 'title-asc',
  };
  const url = contracts.documentFilterToParams(filter).toString();
  assert.deepEqual(contracts.documentFilterFromParams(new URLSearchParams(url)), filter);
  assert.equal(contracts.documentFilterToParams({ sort: 'date-desc' }).toString(), '');
  assert.deepEqual(
    contracts.documentFilterFromParams(new URLSearchParams('untagged=true&foo=bar')),
    { untagged: true },
  );
  const folder = { folder: id, subfolders: true };
  assert.deepEqual(
    contracts.documentFilterFromParams(contracts.documentFilterToParams(folder)),
    folder,
  );
});

test('invalid filters are ignored in links but rejected by the API', () => {
  const invalid = {
    q: ' ',
    types: 'pdf,image',
    extensions: 'pdf',
    tags: 'steuer',
    untagged: 'no',
    folder: 'steuer',
    unfiled: 'false',
    dateTo: '2026-02-30',
    minSize: '-1',
    maxSize: '1e3',
    sort: 'name',
  };
  assert.deepEqual(contracts.documentFilterFromParams(new URLSearchParams(invalid)), {});
  for (const [key, value] of Object.entries({
    ...invalid,
    limit: '1000',
    cursor: '1',
    timeZone: 'Mars/Phobos',
    foo: 'bar',
  })) {
    assert.equal(
      contracts.documentPageQuerySchema.safeParse({ [key]: value }).success,
      false,
      `${key}=${value}`,
    );
  }
  assert.equal(contracts.documentPageQuerySchema.safeParse({ timeZone: '+01:00' }).success, false);
  assert.deepEqual(
    contracts.documentPageQuerySchema.parse({ types: 'pdf,pdf', timeZone: 'Europe/Berlin' }),
    { types: ['pdf'], limit: 60, timeZone: 'Europe/Berlin' },
  );
});

test('saved searches need a name and a filter', () => {
  const schema = contracts.createSavedSearchRequestSchema;
  assert.deepEqual(schema.parse({ name: ' Steuer ', filter: { q: 'Beleg' } }), {
    name: 'Steuer',
    filter: { q: 'Beleg' },
    pinned: false,
  });
  assert.equal(schema.safeParse({ name: 'Steuer', filter: {} }).success, false);
  assert.equal(schema.safeParse({ name: 'Steuer', filter: { foo: 1 } }).success, false);
  assert.equal(schema.safeParse({ name: ' ', filter: { q: 'Beleg' } }).success, false);
});

test('folders need a name and a known color', () => {
  const create = contracts.createFolderRequestSchema;
  assert.deepEqual(create.parse({ name: ' Haus ', color: 'blue' }), {
    name: 'Haus',
    color: 'blue',
  });
  assert.equal(create.safeParse({ name: ' ', color: 'blue' }).success, false);
  assert.equal(create.safeParse({ name: 'Haus', color: 'black' }).success, false);
  assert.equal(create.safeParse({ name: 'Haus', color: 'blue', parentId: 'x' }).success, false);
  assert.equal(contracts.updateFolderRequestSchema.safeParse({}).success, false);
});

test('trashed documents may have no purge date', () => {
  const trashed = {
    id,
    name: 'invoice.pdf',
    title: null,
    documentDate: '2026-07-31',
    tags: [{ id, name: 'Steuer', color: 'blue' }],
    size: 42,
    mimeType: 'application/pdf',
    fileCreatedAt: '2026-08-01T00:00:00.000Z',
    createdAt: '2026-08-02T00:00:00.000Z',
    hasThumbnail: false,
    processingState: 'processing',
    failedSteps: [],
    folderId: null,
    deletedAt: '2026-12-01T00:00:00.000Z',
    purgeAt: null,
  };
  assert.deepEqual(contracts.trashedDocumentResponseSchema.parse(trashed), trashed);
  assert.equal(
    contracts.trashedDocumentResponseSchema.safeParse({ ...trashed, deletedAt: null }).success,
    false,
  );
});

test('enum and event contracts reject unknown literals', () => {
  assert.equal(contracts.documentUploadStatusSchema.safeParse('duplicate').success, true);
  assert.equal(contracts.documentUploadStatusSchema.safeParse('pending').success, false);
  assert.equal(
    contracts.appEventSchema.safeParse({
      id,
      type: contracts.APP_EVENTS.DOCUMENT_THUMBNAIL_GENERATED,
      occurredAt: '2026-08-02T00:00:00.000Z',
      data: { documentId: id },
    }).success,
    true,
  );
});

test('every setting has a valid default and its own environment variables', () => {
  const names = [contracts.UI_CONFIG_DISABLED_ENV];
  for (const key of contracts.SETTING_KEYS) {
    const setting = contracts.SETTINGS[key];
    assert.deepEqual(setting.schema.parse(setting.default), setting.default, key);
    names.push(setting.env, ...(setting.legacyEnv ? [setting.legacyEnv] : []));
  }
  assert.equal(new Set(names).size, names.length);
});

test('setting schemas accept only values that work', () => {
  const accepts = (key, value) => contracts.SETTINGS[key].schema.safeParse(value).success;

  assert.equal(accepts('general.publicUrl', 'https://arcivo.example.com'), true);
  assert.equal(accepts('general.publicUrl', 'https://example.com/arcivo'), false);
  assert.equal(accepts('general.publicUrl', 'javascript:alert(1)'), false);
  for (const value of ['0', '1', '172.20.0.0/16', '10.0.0.1, 10.0.0.2']) {
    assert.equal(accepts('general.trustProxy', value), true, value);
  }
  assert.equal(accepts('general.trustProxy', 'true'), false);
  assert.equal(accepts('auth.oidc.scopes', 'profile email'), false);
  // A slash at the end is part of the issuer, for example with Authentik.
  assert.equal(
    contracts.SETTINGS['auth.oidc.issuerUrl'].schema.parse('https://id.example.com/o/arcivo/'),
    'https://id.example.com/o/arcivo/',
  );
});

test('setting changes need at least one known setting', () => {
  const accepts = (changes) => contracts.updateSettingsRequestSchema.safeParse({ changes }).success;
  assert.equal(accepts({ 'auth.sessionDays': 30, 'auth.oidc.name': null }), true);
  assert.equal(accepts({}), false);
  assert.equal(accepts({ 'auth.unknown': 1 }), false);
});
