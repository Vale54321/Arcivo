import { BadRequestException, ConflictException, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  SETTINGS,
  SETTING_KEYS,
  UI_CONFIG_DISABLED_ENV,
  type SettingChanges,
  type SettingKey,
  type SettingState,
  type SettingValue,
  type SettingValues,
  type SettingsError,
  type SettingsResponse,
} from '@arcivo/api-contracts';
import { SecretBoxService } from 'common/crypto/secret-box.service';
import { SYSTEM_SETTINGS } from 'config/config.schema';
import { DatabaseMigrationService } from 'database/database-migration.service';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';
import {
  defaultSettings,
  parseEnvironmentSetting,
  parseSetting,
  type SettingProblems,
} from './setting-values';
import { SettingsRepository } from './settings.repository';

/** Finds settings that do not fit together, such as a login without its address. */
export type SettingsRule = (values: Readonly<SettingValues>) => SettingProblems;

/**
 * Holds the current server settings. A value comes from the first of these
 * places that has one:
 *
 * 1. the settings page (stored in the database), unless it is turned off with
 *    ARCIVO_UI_CONFIG_DISABLED
 * 2. the environment variable
 * 3. the default in the catalog
 *
 * Changes apply immediately. Read a setting where it is used instead of keeping
 * a copy, or use `watch` if something has to be set up again.
 */
@Injectable()
export class SettingsService extends BaseService implements OnModuleInit {
  readonly uiConfigDisabled: boolean;

  private readonly fromEnvironment: ReadonlyMap<SettingKey, unknown>;
  private saved: ReadonlyMap<SettingKey, unknown> = new Map();
  private values: SettingValues | null = null;
  private readonly rules: SettingsRule[] = [];
  private readonly watchers: { keys: readonly SettingKey[]; apply: () => void }[] = [];

  constructor(
    private readonly configService: ConfigService,
    private readonly repository: SettingsRepository,
    private readonly secretBox: SecretBoxService,
    private readonly migrations: DatabaseMigrationService,
    loggingService: LoggingService,
  ) {
    super(loggingService);
    this.uiConfigDisabled = configService.get<boolean>(UI_CONFIG_DISABLED_ENV) ?? false;
    this.fromEnvironment = this.readEnvironment();
  }

  async onModuleInit(): Promise<void> {
    await this.migrations.migrate();
    await this.reload();

    const problems = Object.entries(this.findProblems(this.current())).map(
      ([key, problem]) => `${SETTINGS[key as SettingKey].env} is ${problem}`,
    );
    if (problems.length === 0) return;
    const message = `The settings do not fit together: ${problems.join(', ')}`;
    // Without the settings page there is no other place to notice and fix it.
    if (this.uiConfigDisabled) throw new Error(message);
    this.logger.warn(message);
  }

  get<TKey extends SettingKey>(key: TKey): SettingValue<TKey> {
    return this.current()[key] as SettingValue<TKey>;
  }

  all(): Readonly<SettingValues> {
    return this.current();
  }

  /** Runs `apply` once the settings are loaded and whenever one of them changes. */
  watch(keys: readonly SettingKey[], apply: () => void): void {
    this.watchers.push({ keys, apply });
    if (this.values) this.run(apply);
  }

  addRule(rule: SettingsRule): void {
    this.rules.push(rule);
  }

  /** The settings as they would be after the changes, without saving them. */
  preview(changes: SettingChanges): SettingValues {
    if (Object.keys(changes).length > 0) this.assertEditable();
    return this.combine(this.applyChanges(this.parseChanges(changes)));
  }

  async update(changes: SettingChanges): Promise<void> {
    this.assertEditable();
    const parsed = this.parseChanges(changes);

    // Problems that were there before must not block an unrelated change.
    const existing = this.findProblems(this.current());
    const problems = Object.entries(
      this.findProblems(this.combine(this.applyChanges(parsed))),
    ).filter(([key]) => !(key in existing) || key in changes);
    if (problems.length > 0) throw rejected(Object.fromEntries(problems));

    await this.repository.save(
      new Map(
        [...parsed].map(([key, value]) => [
          key,
          value === null ? null : this.serialize(key, value),
        ]),
      ),
    );
    await this.reload();
    // Without the values, because some of them are secret.
    this.logger.log(`Settings changed: ${[...parsed.keys()].join(', ')}`);
  }

  describe(): SettingsResponse {
    return {
      uiConfigDisabled: this.uiConfigDisabled,
      settings: Object.fromEntries(
        SETTING_KEYS.map((key) => [key, this.describeSetting(key)]),
      ) as SettingsResponse['settings'],
      system: SYSTEM_SETTINGS.map(({ env, secret }) => ({
        env,
        value: secret ? null : (this.configService.get<string | number | boolean>(env) ?? null),
      })),
    };
  }

  private describeSetting(key: SettingKey): SettingState {
    const value = this.get(key);
    return {
      value: SETTINGS[key].type === 'secret' ? null : value,
      isSet: value !== '',
      source: this.saved.has(key)
        ? 'saved'
        : this.fromEnvironment.has(key)
          ? 'environment'
          : 'default',
    };
  }

  private current(): SettingValues {
    if (!this.values) throw new Error('The settings are not loaded yet');
    return this.values;
  }

  private assertEditable(): void {
    if (this.uiConfigDisabled) {
      throw new ConflictException(
        `Settings are managed with environment variables (${UI_CONFIG_DISABLED_ENV})`,
      );
    }
  }

  private readEnvironment(): Map<SettingKey, unknown> {
    const values = new Map<SettingKey, unknown>();
    for (const key of SETTING_KEYS) {
      const { env } = SETTINGS[key];
      const text = this.configService.get<unknown>(env);
      if (text === undefined) continue;
      const result = parseEnvironmentSetting(key, text);
      // The value is left out, because it can be a secret.
      if (!result.ok) throw new Error(`The value of ${env} is not valid: ${result.message}`);
      values.set(key, result.value);
    }
    return values;
  }

  private async reload(): Promise<void> {
    const previous = this.values;
    this.saved = this.uiConfigDisabled ? new Map() : await this.readSaved();
    const values = this.combine(this.saved);
    this.values = values;

    for (const { keys, apply } of this.watchers) {
      if (!previous || keys.some((key) => previous[key] !== values[key])) this.run(apply);
    }
  }

  private async readSaved(): Promise<Map<SettingKey, unknown>> {
    const values = new Map<SettingKey, unknown>();
    for (const row of await this.repository.findAll()) {
      // Settings of a newer or older version are kept, but not used.
      if (!(row.key in SETTINGS)) continue;
      const key = row.key as SettingKey;
      const result = this.deserialize(key, row.value);
      if (result?.ok) values.set(key, result.value);
      else this.logger.warn(`The saved value of ${key} cannot be used. Please enter it again.`);
    }
    return values;
  }

  private combine(saved: ReadonlyMap<SettingKey, unknown>): SettingValues {
    const values: SettingValues = {
      ...defaultSettings(),
      ...Object.fromEntries(this.fromEnvironment),
      ...Object.fromEntries(saved),
    };
    // Before this switch existed, the group alone was enough. An update must not
    // change who decides about the role.
    if (!saved.has('auth.oidc.syncAdmins') && !this.fromEnvironment.has('auth.oidc.syncAdmins')) {
      values['auth.oidc.syncAdmins'] = values['auth.oidc.adminGroup'] !== '';
    }
    return values;
  }

  private parseChanges(changes: SettingChanges): Map<SettingKey, unknown> {
    const parsed = new Map<SettingKey, unknown>();
    const problems: SettingProblems = {};
    for (const [name, value] of Object.entries(changes)) {
      const key = name as SettingKey;
      if (value === null || value === undefined) {
        parsed.set(key, null);
        continue;
      }
      const result = parseSetting(key, value);
      if (result.ok) parsed.set(key, result.value);
      else problems[key] = 'invalid';
    }
    if (Object.keys(problems).length > 0) throw rejected(problems);
    return parsed;
  }

  private applyChanges(changes: ReadonlyMap<SettingKey, unknown>): Map<SettingKey, unknown> {
    const saved = new Map(this.saved);
    for (const [key, value] of changes) {
      if (value === null) saved.delete(key);
      else saved.set(key, value);
    }
    return saved;
  }

  private findProblems(values: SettingValues): SettingProblems {
    return Object.assign({}, ...this.rules.map((rule) => rule(values))) as SettingProblems;
  }

  private serialize(key: SettingKey, value: unknown): string {
    const json = JSON.stringify(value);
    return SETTINGS[key].type === 'secret' ? this.secretBox.seal(json, `setting:${key}`) : json;
  }

  private deserialize(key: SettingKey, stored: string) {
    const json =
      SETTINGS[key].type === 'secret' ? this.secretBox.open(stored, `setting:${key}`) : stored;
    if (json === null) return null;
    try {
      return parseSetting(key, JSON.parse(json));
    } catch {
      return null;
    }
  }

  private run(apply: () => void): void {
    try {
      apply();
    } catch (error) {
      this.logger.error(`Could not apply changed settings: ${(error as Error).message}`);
    }
  }
}

function rejected(settings: SettingProblems): BadRequestException {
  const body: SettingsError = { message: 'Some settings are not valid', settings };
  return new BadRequestException({ statusCode: 400, error: 'Bad Request', ...body });
}
