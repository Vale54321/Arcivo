import { redirectLoginErrorSchema, type RedirectLoginError } from '@arcivo/api-contracts';

const MESSAGES: Record<RedirectLoginError, string> = {
	denied: 'Die Anmeldung wurde abgebrochen.',
	expired:
		'Die Anmeldung ist abgelaufen oder wurde unter einer anderen Adresse begonnen. Bitte versuche es erneut.',
	provider_failed:
		'Die Anmeldung beim Anbieter ist fehlgeschlagen. Bitte versuche es erneut oder frage deinen Administrator.',
	not_registered: 'Für dich gibt es noch kein Konto. Bitte frage deinen Administrator.',
	account_exists:
		'Mit deiner E-Mail-Adresse gibt es schon ein Konto. Melde dich mit deinem Passwort an und verknüpfe die Anmeldung unter „Mein Konto“.',
	email_missing:
		'Der Anbieter hat keine gültige E-Mail-Adresse übermittelt. Bitte frage deinen Administrator.',
	already_linked:
		'Dieses Konto ist schon mit einem anderen Benutzer verknüpft, oder du hast bereits ein anderes verknüpft.'
};

/**
 * Reads the result of a login at another provider from the address and removes
 * it, so that it does not appear again after a reload.
 */
export function takeRedirectResult(): { error: string | null; linked: boolean } {
	const url = new URL(window.location.href);
	const code = url.searchParams.get('error');
	const linked = url.searchParams.has('linked');
	if (code === null && !linked) return { error: null, linked: false };

	url.searchParams.delete('error');
	url.searchParams.delete('linked');
	window.history.replaceState(window.history.state, '', url);
	const known = redirectLoginErrorSchema.safeParse(code);
	return {
		error: code === null ? null : MESSAGES[known.success ? known.data : 'provider_failed'],
		linked
	};
}
