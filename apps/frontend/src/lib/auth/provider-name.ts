import type { LoginOptions } from '$lib/api';

export type RedirectProvider = LoginOptions['redirectProviders'][number];

/** A provider that was turned off can still have linked accounts. */
export function providerName(providers: RedirectProvider[], id: string): string {
	return providers.find((provider) => provider.id === id)?.name ?? id.toUpperCase();
}
