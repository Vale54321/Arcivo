import type { SettingKey, SettingSection } from '@arcivo/api-contracts';

export interface SettingText {
	label: string;
	description?: string;
	placeholder?: string;
	/** Shown if the value is not valid. */
	invalid?: string;
	/** Shown if other settings need this one. */
	required?: string;
}

export const SECTION_TEXTS: Record<SettingSection, { title: string; description: string }> = {
	general: {
		title: 'Allgemein',
		description: 'Wie Arcivo im Netzwerk erreichbar ist.'
	},
	authentication: {
		title: 'Anmeldung',
		description: 'Gilt für alle Arten der Anmeldung.'
	},
	oidc: {
		title: 'OpenID Connect',
		description:
			'Anmeldung über einen eigenen Identitätsanbieter wie Pocket ID, Authentik oder Keycloak.'
	},
	documents: {
		title: 'Dokumente',
		description: 'Papierkorb und Umwandlung in PDF.'
	}
};

export const SETTING_TEXTS: Record<SettingKey, SettingText> = {
	'general.publicUrl': {
		label: 'Öffentliche Adresse',
		description: 'Die Adresse, unter der du Arcivo im Browser öffnest. Ohne Pfad.',
		placeholder: 'https://arcivo.example.com',
		invalid: 'Gib eine Adresse mit https:// oder http:// und ohne Pfad ein.',
		required: 'Wird für die Anmeldung über OpenID Connect benötigt.'
	},
	'general.trustProxy': {
		label: 'Vertrauenswürdige Reverse-Proxys',
		description:
			'Anzahl der Proxys vor Arcivo oder ihre Adressen, getrennt durch Kommas. 0 bedeutet: kein Proxy. Nur ändern, wenn niemand den Proxy umgehen kann.',
		placeholder: '0',
		invalid: 'Gib eine Anzahl wie 1 oder Adressen wie 172.20.0.0/16 ein.'
	},
	'auth.passwordLoginEnabled': {
		label: 'Anmeldung mit Passwort',
		description:
			'Wenn ausgeschaltet, können sich nur noch Administratoren mit Passwort anmelden. So kommst du auch dann hinein, wenn der Identitätsanbieter ausfällt.',
		required: 'Kann nur ausgeschaltet werden, solange OpenID Connect eingeschaltet ist.'
	},
	'auth.sessionDays': {
		label: 'Angemeldet bleiben (Tage)',
		description: 'Wer Arcivo so lange nicht benutzt, muss sich neu anmelden.',
		invalid: 'Gib eine ganze Zahl von 1 bis 365 ein.'
	},
	'auth.accessTokenTtl': {
		label: 'Gültigkeit der Zugriffstokens',
		description:
			'Tokens werden automatisch erneuert. Einheiten: s, m, h oder d. Der Standard passt fast immer.',
		placeholder: '15m',
		invalid: 'Gib eine Dauer wie 15m oder 1h ein.'
	},
	'auth.oidc.enabled': {
		label: 'OpenID Connect verwenden',
		description: 'Zeigt auf der Anmeldeseite einen Knopf für den Anbieter.'
	},
	'auth.oidc.name': {
		label: 'Name des Anbieters',
		description: 'Steht auf dem Knopf: „Mit … anmelden“.',
		placeholder: 'Pocket ID',
		invalid: 'Gib einen Namen mit höchstens 40 Zeichen ein.'
	},
	'auth.oidc.issuerUrl': {
		label: 'Issuer-URL',
		description:
			'Die Adresse des Anbieters, genau so wie er sie angibt. Nutze http:// nur in einem Netzwerk, dem du vertraust.',
		placeholder: 'https://id.example.com',
		invalid: 'Gib eine Adresse mit https:// oder http:// ein.',
		required: 'Wird benötigt, wenn OpenID Connect eingeschaltet ist.'
	},
	'auth.oidc.clientId': {
		label: 'Client-ID',
		required: 'Wird benötigt, wenn OpenID Connect eingeschaltet ist.'
	},
	'auth.oidc.clientSecret': {
		label: 'Client-Secret',
		description:
			'Wird verschlüsselt gespeichert und nicht mehr angezeigt. Für öffentliche Clients leer lassen.'
	},
	'auth.oidc.scopes': {
		label: 'Scopes',
		description: 'Welche Daten Arcivo abfragt, getrennt durch Leerzeichen.',
		placeholder: 'openid profile email',
		invalid: '„openid“ muss enthalten sein.'
	},
	'auth.oidc.autoRegister': {
		label: 'Neue Konten automatisch anlegen',
		description:
			'Wer sich beim Anbieter anmelden darf, bekommt ein Arcivo-Konto, mit der E-Mail-Adresse, die der Anbieter nennt. Bestehende Konten verknüpft jeder selbst unter „Mein Konto“.'
	},
	'auth.oidc.syncAdmins': {
		label: 'Administratoren vom Anbieter übernehmen',
		description:
			'Wenn eingeschaltet, entscheidet der Anbieter bei jeder Anmeldung, wer Administrator ist. Bei verknüpften Benutzern ist die Rolle dann in der Benutzerverwaltung gesperrt.'
	},
	'auth.oidc.adminGroup': {
		label: 'Administrator-Gruppe',
		description:
			'Wer beim Anbieter in dieser Gruppe ist, wird Administrator. Alle anderen verlieren die Rolle bei der nächsten Anmeldung, außer dem letzten Administrator mit Passwort. Braucht meist den zusätzlichen Scope „groups“.',
		placeholder: 'arcivo-admins',
		required: 'Wird benötigt, um Administratoren vom Anbieter zu übernehmen.'
	},
	'documents.trashRetentionDays': {
		label: 'Papierkorb leeren nach (Tage)',
		description: 'Danach werden Dokumente endgültig gelöscht. 0 schaltet das Leeren aus.',
		invalid: 'Gib eine ganze Zahl von 0 bis 36500 ein.'
	},
	'documents.gotenbergUrl': {
		label: 'Adresse von Gotenberg',
		description: 'Der Dienst, der Dokumente in PDF umwandelt.',
		placeholder: 'http://gotenberg:3000',
		invalid: 'Gib eine Adresse mit http:// oder https:// ein.'
	}
};
