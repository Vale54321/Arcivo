import { z } from 'zod';

/**
 * The catalog of all server settings that can be changed while Arcivo runs. It
 * is the single source for the API, the environment variables and the settings
 * page. To add a setting, add an entry here and its texts in the frontend
 * (`setting-texts.ts`, the compiler asks for them). Everything else, such as
 * storing, validating and displaying it, works without further code.
 *
 * Settings that Arcivo needs before it can reach its database are not in here.
 * See `config.schema.ts` in the backend.
 */

export const SETTING_SECTIONS = ['general', 'authentication', 'oidc', 'documents'] as const;
export type SettingSection = (typeof SETTING_SECTIONS)[number];

export type SettingType = 'text' | 'url' | 'number' | 'boolean' | 'secret';

export interface SettingDefinition<TSchema extends z.ZodType = z.ZodType> {
  section: SettingSection;
  type: SettingType;
  env: `ARCIVO_${string}`;
  /** Name of the variable before all of them started with ARCIVO_. */
  legacyEnv?: string;
  schema: TSchema;
  /** An empty text means "not set". */
  default: z.output<TSchema>;
}

function define<TSchema extends z.ZodType>(
  definition: SettingDefinition<TSchema>,
): SettingDefinition<TSchema> {
  return definition;
}

const optionalText = z.string().trim().max(500);

// Kept as it is, because a slash at the end is part of the issuer.
const optionalIssuerUrl = z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(2000)]);

/** Without a path, query or fragment: `https://arcivo.example.com`. */
const optionalOrigin = z.union([
  z.literal(''),
  z
    .url({ protocol: /^https?$/ })
    .refine((value) => {
      const { pathname, search, hash, username } = new URL(value);
      return pathname === '/' && !search && !hash && !username;
    }, 'must not contain a path')
    .transform((value) => new URL(value).origin),
]);

const proxyAddress = z.union([
  z.ipv4(),
  z.ipv6(),
  z.cidrv4(),
  z.cidrv6(),
  z.enum(['loopback', 'linklocal', 'uniquelocal']),
]);

/** A number of proxies, or a comma-separated list of addresses and subnets. */
const trustedProxies = z
  .string()
  .trim()
  .refine(
    (value) =>
      /^\d{1,2}$/.test(value) ||
      value.split(',').every((address) => proxyAddress.safeParse(address.trim()).success),
    'must be a number of proxies or a list of addresses and subnets',
  );

export const SETTINGS = {
  'general.publicUrl': define({
    section: 'general',
    type: 'url',
    env: 'ARCIVO_PUBLIC_URL',
    schema: optionalOrigin,
    default: '',
  }),
  'general.trustProxy': define({
    section: 'general',
    type: 'text',
    env: 'ARCIVO_TRUST_PROXY',
    legacyEnv: 'TRUST_PROXY',
    schema: trustedProxies,
    default: '0',
  }),

  'auth.passwordLoginEnabled': define({
    section: 'authentication',
    type: 'boolean',
    env: 'ARCIVO_AUTH_PASSWORD_LOGIN_ENABLED',
    schema: z.boolean(),
    default: true,
  }),
  'auth.sessionDays': define({
    section: 'authentication',
    type: 'number',
    env: 'ARCIVO_AUTH_SESSION_DAYS',
    schema: z.number().int().min(1).max(365),
    default: 7,
  }),
  'auth.accessTokenTtl': define({
    section: 'authentication',
    type: 'text',
    env: 'ARCIVO_AUTH_ACCESS_TOKEN_TTL',
    legacyEnv: 'JWT_ACCESS_TOKEN_TTL',
    schema: z
      .string()
      .trim()
      .regex(/^[1-9]\d{0,4}[smhd]$/),
    default: '15m',
  }),

  'auth.oidc.enabled': define({
    section: 'oidc',
    type: 'boolean',
    env: 'ARCIVO_OIDC_ENABLED',
    schema: z.boolean(),
    default: false,
  }),
  'auth.oidc.name': define({
    section: 'oidc',
    type: 'text',
    env: 'ARCIVO_OIDC_NAME',
    schema: z.string().trim().min(1).max(40),
    default: 'OpenID Connect',
  }),
  'auth.oidc.issuerUrl': define({
    section: 'oidc',
    type: 'url',
    env: 'ARCIVO_OIDC_ISSUER_URL',
    schema: optionalIssuerUrl,
    default: '',
  }),
  'auth.oidc.clientId': define({
    section: 'oidc',
    type: 'text',
    env: 'ARCIVO_OIDC_CLIENT_ID',
    schema: optionalText,
    default: '',
  }),
  'auth.oidc.clientSecret': define({
    section: 'oidc',
    type: 'secret',
    env: 'ARCIVO_OIDC_CLIENT_SECRET',
    schema: optionalText,
    default: '',
  }),
  'auth.oidc.scopes': define({
    section: 'oidc',
    type: 'text',
    env: 'ARCIVO_OIDC_SCOPES',
    schema: optionalText.refine(
      (value) => value.split(/\s+/).includes('openid'),
      'must contain openid',
    ),
    default: 'openid profile email',
  }),
  'auth.oidc.autoRegister': define({
    section: 'oidc',
    type: 'boolean',
    env: 'ARCIVO_OIDC_AUTO_REGISTER',
    schema: z.boolean(),
    default: false,
  }),
  /**
   * Whether the provider decides who is an administrator. Until it is set, it is
   * on if there is an administrator group: the group alone used to turn it on.
   */
  'auth.oidc.syncAdmins': define({
    section: 'oidc',
    type: 'boolean',
    env: 'ARCIVO_OIDC_SYNC_ADMINS',
    schema: z.boolean(),
    default: false,
  }),
  'auth.oidc.adminGroup': define({
    section: 'oidc',
    type: 'text',
    env: 'ARCIVO_OIDC_ADMIN_GROUP',
    schema: optionalText,
    default: '',
  }),

  'documents.trashRetentionDays': define({
    section: 'documents',
    type: 'number',
    env: 'ARCIVO_TRASH_RETENTION_DAYS',
    legacyEnv: 'TRASH_RETENTION_DAYS',
    // Larger values would overflow the calculated purge date.
    schema: z.number().int().min(0).max(36_500),
    default: 30,
  }),
  'documents.gotenbergUrl': define({
    section: 'documents',
    type: 'url',
    env: 'ARCIVO_GOTENBERG_URL',
    legacyEnv: 'GOTENBERG_URL',
    schema: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .transform((value) => value.replace(/\/+$/, '')),
    default: 'http://localhost:3001',
  }),
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<TKey extends SettingKey = SettingKey> = z.output<
  (typeof SETTINGS)[TKey]['schema']
>;
export type SettingValues = { [TKey in SettingKey]: SettingValue<TKey> };

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

/** Switches from the settings page to environment variables. */
export const UI_CONFIG_DISABLED_ENV = 'ARCIVO_UI_CONFIG_DISABLED';

export const settingKeySchema = z.enum(SETTING_KEYS as [SettingKey, ...SettingKey[]]);

const rawValueSchema = z.union([z.string(), z.number(), z.boolean()]);

/** Where a value comes from: saved in Arcivo, an environment variable, or neither. */
export const SETTING_SOURCES = ['saved', 'environment', 'default'] as const;

export const settingStateSchema = z.object({
  /** Always null for secrets. They never leave the server. */
  value: rawValueSchema.nullable(),
  isSet: z.boolean(),
  source: z.enum(SETTING_SOURCES),
});
export type SettingState = z.infer<typeof settingStateSchema>;

export const systemSettingSchema = z.object({
  env: z.string(),
  /** Null for secrets. */
  value: rawValueSchema.nullable(),
});
export type SystemSetting = z.infer<typeof systemSettingSchema>;

export const settingsResponseSchema = z.object({
  uiConfigDisabled: z.boolean(),
  settings: z.record(settingKeySchema, settingStateSchema),
  /** Settings that can only be changed with environment variables. */
  system: z.array(systemSettingSchema),
});
export type SettingsResponse = z.infer<typeof settingsResponseSchema>;

/**
 * Settings to change. Others keep their value. `null` removes the saved value,
 * so that the environment variable or the default applies again.
 */
export const settingChangesSchema = z.partialRecord(settingKeySchema, rawValueSchema.nullable());
export type SettingChanges = z.infer<typeof settingChangesSchema>;

export const updateSettingsRequestSchema = z
  .object({ changes: settingChangesSchema })
  .strict()
  .refine(({ changes }) => Object.keys(changes).length > 0, 'At least one setting is required');
export type UpdateSettingsRequest = z.infer<typeof updateSettingsRequestSchema>;

/** Why a setting was rejected. `required` depends on other settings. */
export const SETTING_PROBLEMS = ['invalid', 'required'] as const;
export type SettingProblem = (typeof SETTING_PROBLEMS)[number];

export const settingsErrorSchema = z.object({
  message: z.string(),
  settings: z.partialRecord(settingKeySchema, z.enum(SETTING_PROBLEMS)),
});
export type SettingsError = z.infer<typeof settingsErrorSchema>;
