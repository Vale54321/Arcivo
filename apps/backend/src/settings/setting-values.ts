import {
  SETTINGS,
  SETTING_KEYS,
  type SettingKey,
  type SettingProblem,
  type SettingValue,
  type SettingValues,
} from '@arcivo/api-contracts';

export type SettingProblems = Partial<Record<SettingKey, SettingProblem>>;

/** Checks a value and brings it into its normal form. */
export function parseSetting<TKey extends SettingKey>(
  key: TKey,
  value: unknown,
): { ok: true; value: SettingValue<TKey> } | { ok: false; message: string } {
  const result = SETTINGS[key].schema.safeParse(value);
  if (result.success) return { ok: true, value: result.data as SettingValue<TKey> };
  return { ok: false, message: result.error.issues.map(({ message }) => message).join(', ') };
}

/** Environment variables are always text, so numbers and booleans are converted first. */
export function parseEnvironmentSetting<TKey extends SettingKey>(key: TKey, text: unknown) {
  return parseSetting(key, fromText(key, String(text).trim()));
}

export function defaultSettings(): SettingValues {
  return Object.fromEntries(
    SETTING_KEYS.map((key) => [key, SETTINGS[key].default]),
  ) as unknown as SettingValues;
}

function fromText(key: SettingKey, text: string): unknown {
  switch (SETTINGS[key].type) {
    case 'number':
      return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text;
    case 'boolean':
      return { true: true, false: false }[text.toLowerCase()] ?? text;
    default:
      return text;
  }
}
