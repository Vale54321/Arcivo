import {
	SETTINGS,
	SETTING_KEYS,
	settingsErrorSchema,
	type SettingChanges,
	type SettingKey,
	type SettingProblem,
	type SettingSection,
	type SettingState
} from '@arcivo/api-contracts';

/** What is in a form field. Empty number fields contain null or undefined. */
export type Draft = string | number | boolean | null | undefined;
export type Drafts = Partial<Record<SettingKey, Draft>>;
export type Problems = Partial<Record<SettingKey, SettingProblem>>;
type States = Record<SettingKey, SettingState>;

export function settingsInSection(section: SettingSection): SettingKey[] {
	return SETTING_KEYS.filter((key) => SETTINGS[key].section === section);
}

/** Secrets start empty, because the server does not return them. */
export function toDraft(state: SettingState): Draft {
	return state.value ?? '';
}

export function toDrafts(keys: SettingKey[], states: States): Drafts {
	return Object.fromEntries(keys.map((key) => [key, toDraft(states[key])]));
}

export function findChanges(drafts: Drafts, states: States): SettingChanges {
	const changes: SettingChanges = {};
	for (const [name, draft] of Object.entries(drafts)) {
		const key = name as SettingKey;
		if (draft !== toDraft(states[key])) changes[key] = draft ?? '';
	}
	return changes;
}

export function findInvalid(changes: SettingChanges): Problems {
	const problems: Problems = {};
	for (const [name, value] of Object.entries(changes)) {
		const key = name as SettingKey;
		if (!SETTINGS[key].schema.safeParse(value).success) problems[key] = 'invalid';
	}
	return problems;
}

/** Reads from an API error which settings were rejected. */
export function readProblems(payload: unknown): Problems | null {
	const result = settingsErrorSchema.safeParse(payload);
	return result.success ? result.data.settings : null;
}
