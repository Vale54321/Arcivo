import { SETTINGS, SETTING_KEYS, UI_CONFIG_DISABLED_ENV } from '@arcivo/api-contracts';
import { Logger } from '@nestjs/common';
import { SYSTEM_SETTINGS, configValidationSchema } from './config.schema';

type Environment = Record<string, unknown>;

/** Every variable that Arcivo knows, with the name it had in earlier versions. */
const VARIABLES: ReadonlyMap<string, string | undefined> = new Map([
  ...SYSTEM_SETTINGS.map(({ env, legacyEnv }) => [env, legacyEnv] as const),
  ...SETTING_KEYS.map((key) => {
    const setting: { env: string; legacyEnv?: string } = SETTINGS[key];
    return [setting.env, setting.legacyEnv] as const;
  }),
  [UI_CONFIG_DISABLED_ENV, undefined] as const,
]);

/**
 * Prepares the environment for the ConfigModule: accepts the names of earlier
 * versions, checks the values and returns them under their ARCIVO_ names.
 *
 * The runtime settings are passed on as plain text. The SettingsService checks
 * them, because it also has to combine them with the saved ones.
 */
export function loadEnvironment(
  environment: Environment,
  logger: Pick<Logger, 'warn'> = new Logger('Configuration'),
): Environment {
  const resolved: Environment = { ...environment };

  for (const [name, legacyName] of VARIABLES) {
    // Compose sets variables without a value to an empty text.
    if (resolved[name] === '') delete resolved[name];
    if (resolved[name] !== undefined || !legacyName) continue;

    const legacyValue = environment[legacyName];
    if (legacyValue === undefined || legacyValue === '') continue;
    resolved[name] = legacyValue;
    logger.warn(`${legacyName} is deprecated. Use ${name} instead.`);
  }

  for (const name of Object.keys(environment)) {
    // A typo would otherwise go unnoticed, for example in ARCIVO_OIDC_CLIENTID.
    if (name.startsWith('ARCIVO_') && !VARIABLES.has(name)) {
      logger.warn(`The environment variable ${name} is unknown and has no effect.`);
    }
  }

  const { error, value } = configValidationSchema.validate(resolved, { allowUnknown: true });
  if (error) throw new Error(`Config validation error: ${error.message}`);
  return value as Environment;
}
