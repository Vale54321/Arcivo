import { UI_CONFIG_DISABLED_ENV } from '@arcivo/api-contracts';
import * as Joi from 'joi';
import { resolve } from 'node:path';

interface SystemSettingDefinition {
  env: `ARCIVO_${string}`;
  /** Name of the variable before all of them started with ARCIVO_. */
  legacyEnv?: string;
  secret?: boolean;
  schema: Joi.Schema;
}

/**
 * Settings that Arcivo needs before it can read its database. They can only be
 * set with environment variables, and the settings page shows them read-only.
 * All other settings are in the catalog in `libs/api-contracts/src/settings.ts`.
 */
export const SYSTEM_SETTINGS: readonly SystemSettingDefinition[] = [
  { env: 'ARCIVO_PORT', legacyEnv: 'PORT', schema: Joi.number().port().default(3000) },
  {
    env: 'ARCIVO_DB_HOST',
    legacyEnv: 'DB_HOST',
    schema: Joi.string().default('localhost'),
  },
  { env: 'ARCIVO_DB_PORT', legacyEnv: 'DB_PORT', schema: Joi.number().port().default(5432) },
  {
    env: 'ARCIVO_DB_USERNAME',
    legacyEnv: 'DB_USERNAME',
    schema: Joi.string().default('arcivo'),
  },
  {
    env: 'ARCIVO_DB_PASSWORD',
    legacyEnv: 'DB_PASSWORD',
    secret: true,
    schema: Joi.string().required(),
  },
  {
    env: 'ARCIVO_DB_DATABASE',
    legacyEnv: 'DB_DATABASE',
    schema: Joi.string().default('arcivo'),
  },
  {
    env: 'ARCIVO_REDIS_HOST',
    legacyEnv: 'REDIS_HOST',
    schema: Joi.string().default('localhost'),
  },
  { env: 'ARCIVO_REDIS_PORT', legacyEnv: 'REDIS_PORT', schema: Joi.number().port().default(6379) },
  {
    // Signs the access tokens. Also encrypts the secrets among the saved
    // settings, which have to be entered again after it was changed.
    env: 'ARCIVO_JWT_SECRET',
    legacyEnv: 'JWT_SECRET',
    secret: true,
    schema: Joi.string().min(32).required(),
  },
  {
    // Keep uploaded files outside the application directory so app relocations
    // and rebuilds do not make existing documents unavailable.
    env: 'ARCIVO_STORAGE_ROOT',
    legacyEnv: 'STORAGE_ROOT',
    schema: Joi.string().default(resolve(__dirname, '../../../../data/library')),
  },
  {
    // Local development only. When enabled, the frontend can request a token for
    // the seeded administrator without submitting credentials.
    env: 'ARCIVO_DEV_AUTO_AUTH_DEFAULT_ADMIN',
    legacyEnv: 'DEV_AUTO_AUTH_DEFAULT_ADMIN',
    schema: Joi.boolean().default(false),
  },
];

export const configValidationSchema = Joi.object({
  ...Object.fromEntries(SYSTEM_SETTINGS.map(({ env, schema }) => [env, schema])),
  // Turns the settings page off. All settings then come from the environment.
  [UI_CONFIG_DISABLED_ENV]: Joi.boolean().default(false),
});
