import { BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SettingKey } from '@arcivo/api-contracts';
import { SecretBoxService } from 'common/crypto/secret-box.service';
import { DatabaseMigrationService } from 'database/database-migration.service';
import { LoggingService } from 'logging/logging.service';
import { SettingsRepository } from '../settings.repository';
import { SettingsService } from '../settings.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

describe(SettingsService.name, () => {
  let rows: Map<string, string>;
  let warn: jest.Mock;

  function create(environment: Record<string, unknown> = {}): SettingsService {
    const config = {
      get: (name: string) => environment[name],
      getOrThrow: () => 'a'.repeat(32),
    } as unknown as ConfigService;
    const repository = {
      findAll: async () => [...rows].map(([key, value]) => ({ key, value })),
      save: async (changes: Map<SettingKey, string | null>) => {
        for (const [key, value] of changes) {
          if (value === null) rows.delete(key);
          else rows.set(key, value);
        }
      },
    } as unknown as SettingsRepository;
    return new SettingsService(
      config,
      repository,
      new SecretBoxService(config),
      { migrate: jest.fn() } as unknown as DatabaseMigrationService,
      {
        setContext: jest.fn(),
        log: jest.fn(),
        warn,
        error: jest.fn(),
      } as unknown as LoggingService,
    );
  }

  async function start(environment: Record<string, unknown> = {}): Promise<SettingsService> {
    const service = create(environment);
    await service.onModuleInit();
    return service;
  }

  beforeEach(() => {
    rows = new Map();
    warn = jest.fn();
  });

  it('prefers the saved value, then the environment, then the default', async () => {
    const service = await start({ ARCIVO_TRASH_RETENTION_DAYS: '14' });
    const state = () => service.describe().settings['documents.trashRetentionDays'];

    expect(service.get('auth.sessionDays')).toBe(7);
    expect(state()).toEqual({ value: 14, isSet: true, source: 'environment' });

    await service.update({ 'documents.trashRetentionDays': 60 });
    expect(state()).toEqual({ value: 60, isSet: true, source: 'saved' });

    await service.update({ 'documents.trashRetentionDays': null });
    expect(state()).toEqual({ value: 14, isSet: true, source: 'environment' });
  });

  it('keeps saved values after a restart', async () => {
    await (await start()).update({ 'auth.oidc.clientSecret': 's3cret', 'auth.sessionDays': 30 });

    const service = await start();
    expect(service.get('auth.oidc.clientSecret')).toBe('s3cret');
    expect(service.get('auth.sessionDays')).toBe(30);
  });

  it('encrypts secrets and never shows them', async () => {
    const service = await start({ ARCIVO_DB_PASSWORD: 'db-s3cret' });
    await service.update({ 'auth.oidc.clientSecret': 's3cret' });

    expect(rows.get('auth.oidc.clientSecret')).not.toContain('s3cret');
    expect(service.describe().settings['auth.oidc.clientSecret']).toEqual({
      value: null,
      isSet: true,
      source: 'saved',
    });
    expect(JSON.stringify(service.describe())).not.toContain('s3cret');
  });

  it('ignores a saved value that it cannot read', async () => {
    rows.set('auth.oidc.clientSecret', 'v1.broken');
    rows.set('auth.sessionDays', '"text"');
    rows.set('from.another.version', '1');

    const service = await start();

    expect(service.get('auth.oidc.clientSecret')).toBe('');
    expect(service.get('auth.sessionDays')).toBe(7);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  describe('with ARCIVO_UI_CONFIG_DISABLED', () => {
    const disabled = { ARCIVO_UI_CONFIG_DISABLED: true };

    it('only uses the environment and cannot be changed', async () => {
      rows.set('documents.trashRetentionDays', '60');
      const service = await start({ ...disabled, ARCIVO_TRASH_RETENTION_DAYS: '14' });

      expect(service.get('documents.trashRetentionDays')).toBe(14);
      expect(service.describe().uiConfigDisabled).toBe(true);
      await expect(service.update({ 'auth.sessionDays': 1 })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('does not start with settings that do not fit together', async () => {
      const service = create(disabled);
      service.addRule(() => ({ 'auth.oidc.issuerUrl': 'required' }));
      await expect(service.onModuleInit()).rejects.toThrow('ARCIVO_OIDC_ISSUER_URL is required');
    });
  });

  it.each([
    ['ARCIVO_TRASH_RETENTION_DAYS', '-1'],
    // Larger values would overflow the calculated purge date.
    ['ARCIVO_TRASH_RETENTION_DAYS', '36501'],
    ['ARCIVO_TRASH_RETENTION_DAYS', '1.5'],
    ['ARCIVO_TRASH_RETENTION_DAYS', 'many'],
    ['ARCIVO_OIDC_ENABLED', 'maybe'],
    ['ARCIVO_TRUST_PROXY', 'true'],
    ['ARCIVO_TRUST_PROXY', '10.0.0.0/99'],
    ['ARCIVO_AUTH_ACCESS_TOKEN_TTL', '15'],
    ['ARCIVO_PUBLIC_URL', 'https://example.com/arcivo'],
    ['ARCIVO_PUBLIC_URL', 'javascript:alert(1)'],
    ['ARCIVO_OIDC_SCOPES', 'profile email'],
  ])('refuses to start with %s=%s', (name, value) => {
    expect(() => create({ [name]: value })).toThrow(name);
  });

  it.each([
    ['general.trustProxy', 'ARCIVO_TRUST_PROXY', '172.20.0.0/16, loopback', undefined],
    ['general.publicUrl', 'ARCIVO_PUBLIC_URL', 'https://Example.com/', 'https://example.com'],
    ['auth.oidc.enabled', 'ARCIVO_OIDC_AUTO_REGISTER', 'TRUE', false],
    ['auth.oidc.autoRegister', 'ARCIVO_OIDC_AUTO_REGISTER', 'TRUE', true],
    ['documents.trashRetentionDays', 'ARCIVO_TRASH_RETENTION_DAYS', '0', 0],
    // The slash is part of the issuer, for example with Authentik.
    ['auth.oidc.issuerUrl', 'ARCIVO_OIDC_ISSUER_URL', 'https://id.example.com/o/a/', undefined],
  ] as const)('reads %s from %s=%s', async (key, name, text, value) => {
    expect((await start({ [name]: text })).get(key)).toBe(value ?? text);
  });

  it('saves nothing if one of the values is not valid', async () => {
    const service = await start();
    const error = await service
      .update({ 'auth.sessionDays': 30, 'documents.trashRetentionDays': -1 })
      .catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      settings: { 'documents.trashRetentionDays': 'invalid' },
    });
    expect(rows.size).toBe(0);
  });

  it('applies rules, but not to problems that a change has nothing to do with', async () => {
    const service = await start({ ARCIVO_OIDC_ENABLED: 'true' });
    service.addRule((values) =>
      values['auth.oidc.enabled'] && !values['auth.oidc.clientId']
        ? { 'auth.oidc.clientId': 'required' }
        : {},
    );

    await expect(service.update({ 'auth.oidc.clientId': '' })).rejects.toThrow();
    await expect(service.update({ 'auth.sessionDays': 30 })).resolves.toBeUndefined();
    await service.update({ 'auth.oidc.enabled': false });
    await expect(service.update({ 'auth.oidc.enabled': true })).rejects.toThrow();
  });

  describe('who decides about administrators', () => {
    const key = 'auth.oidc.syncAdmins';

    it('is Arcivo by default', async () => {
      expect((await start()).get(key)).toBe(false);
    });

    it('stays the provider after an update with an administrator group', async () => {
      expect((await start({ ARCIVO_OIDC_ADMIN_GROUP: 'admins' })).get(key)).toBe(true);

      rows.set('auth.oidc.adminGroup', '"admins"');
      const service = await start();
      expect(service.get(key)).toBe(true);

      await service.update({ [key]: false });
      expect(service.get(key)).toBe(false);
      expect((await start()).get(key)).toBe(false);
    });

    it('is Arcivo if the environment says so', async () => {
      const service = await start({
        ARCIVO_OIDC_ADMIN_GROUP: 'admins',
        ARCIVO_OIDC_SYNC_ADMINS: 'false',
      });
      expect(service.get(key)).toBe(false);
    });
  });

  it('tells watchers once at the start and after changes of their settings', async () => {
    const service = create();
    const apply = jest.fn();
    service.watch(['auth.sessionDays'], apply);
    expect(apply).not.toHaveBeenCalled();

    await service.onModuleInit();
    expect(apply).toHaveBeenCalledTimes(1);
    await service.update({ 'documents.trashRetentionDays': 1 });
    expect(apply).toHaveBeenCalledTimes(1);
    await service.update({ 'auth.sessionDays': 1 });
    expect(apply).toHaveBeenCalledTimes(2);
  });
});
