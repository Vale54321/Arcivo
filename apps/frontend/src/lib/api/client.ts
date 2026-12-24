import { PUBLIC_API_BASE_URL } from '$env/static/public';
import {
	clearAccessToken,
	getAccessToken,
	isAccessTokenExpiring,
	isOtherUser,
	setAccessToken
} from '$lib/auth';
import {
	accessTokenResponseSchema,
	addToSavedSearchResponseSchema,
	apiErrorResponseSchema,
	authorizationUrlResponseSchema,
	documentFilterToParams,
	documentPageResponseSchema,
	documentResponseSchema,
	documentSearchResultsResponseSchema,
	documentUploadResponseSchema,
	documentYearsResponseSchema,
	identitiesResponseSchema,
	loginOptionsResponseSchema,
	settingsResponseSchema,
	testProviderResponseSchema,
	savedSearchContentsResponseSchema,
	savedSearchesResponseSchema,
	savedSearchResponseSchema,
	tagResponseSchema,
	tagsResponseSchema,
	trashedDocumentsResponseSchema,
	userResponseSchema,
	usersResponseSchema
} from '@arcivo/api-contracts';
import type {
	AccessTokenResponse,
	AddToFolderResult,
	AuthorizationUrl,
	CreateSavedSearchInput,
	CreateTagInput,
	CreateUserInput,
	DocumentDetails,
	DocumentFilter,
	DocumentPage,
	DocumentPageOptions,
	DocumentYear,
	FolderContent,
	SavedSearch,
	LinkedIdentity,
	LoginOptions,
	ProviderTestResult,
	SearchResult,
	ServerSettings,
	SettingChanges,
	ResetUserPasswordInput,
	Tag,
	TrashedDocument,
	UpdateDocumentInput,
	UpdateSavedSearchInput,
	UpdateTagInput,
	UpdateUserInput,
	UploadDocumentOptions,
	UploadResult,
	User
} from './types';

export type FetchLike = typeof globalThis.fetch;

export interface ApiClientOptions {
	baseUrl?: string;
	fetch?: FetchLike;
	accessToken?: () => string | null;
	/** Has to remove everything of the previous user from the page. */
	onUserSwitched?: () => void;
}

interface ResponseSchema<T> {
	parse(value: unknown): T;
}

const API_PATHS = {
	documents: '/v1/document',
	trash: '/v1/document/trash',
	tags: '/v1/tags',
	savedSearches: '/v1/saved-searches',
	login: '/v1/auth/login',
	developmentLogin: '/v1/auth/development-login',
	refresh: '/v1/auth/refresh',
	logout: '/v1/auth/logout',
	authProviders: '/v1/auth/providers',
	identities: '/v1/auth/identities',
	settings: '/v1/settings',
	users: '/v1/users',
	events: '/v1/events'
} as const;

/**
 * - `switched`: somebody else is logged in now
 * - `unavailable`: the server did not answer, so the session may still exist
 */
export type SessionState = 'renewed' | 'switched' | 'ended' | 'unavailable';

/** Decides when a day begins. Undefined if the browser does not know it. */
function localTimeZone(): string | undefined {
	return new Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
}

export class ApiError extends Error {
	readonly status: number;
	readonly payload?: unknown;

	constructor(status: number, message: string, payload?: unknown) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
		this.payload = payload;
	}
}

export class ArcivoApi {
	private readonly baseUrl: string;
	private readonly fetcher: FetchLike;
	private readonly accessToken: () => string | null;
	private readonly onUserSwitched: () => void;
	private refreshing: Promise<SessionState> | null = null;

	constructor({
		baseUrl = PUBLIC_API_BASE_URL || '/api',
		fetch = globalThis.fetch,
		accessToken = getAccessToken,
		onUserSwitched = () => window.location.replace('/')
	}: ApiClientOptions = {}) {
		this.baseUrl = baseUrl.replace(/\/+$/, '');
		this.fetcher = fetch;
		this.accessToken = accessToken;
		this.onUserSwitched = onUserSwitched;
	}

	login(email: string, password: string): Promise<AccessTokenResponse> {
		return this.request(accessTokenResponseSchema, API_PATHS.login, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email, password })
		});
	}

	developmentLogin(): Promise<AccessTokenResponse> {
		return this.request(accessTokenResponseSchema, API_PATHS.developmentLogin, { method: 'POST' });
	}

	/**
	 * Gets a new access token with the session cookie. Requests that need one at
	 * the same time share the result.
	 */
	refreshSession(): Promise<SessionState> {
		this.refreshing ??= this.requestNewToken().finally(() => (this.refreshing = null));
		return this.refreshing;
	}

	/**
	 * Renews the access token if it is about to expire. Throws if somebody else is
	 * logged in now, because the request was not meant for their account.
	 */
	async keepSessionAlive(): Promise<void> {
		if (!this.accessToken() || !isAccessTokenExpiring()) return;
		if ((await this.refreshSession()) === 'switched') {
			throw new ApiError(401, 'Es ist jetzt ein anderer Benutzer angemeldet.');
		}
	}

	logout(): Promise<void> {
		return this.requestNoContent(API_PATHS.logout, { method: 'POST' });
	}

	getLoginOptions(): Promise<LoginOptions> {
		return this.request(loginOptionsResponseSchema, API_PATHS.authProviders);
	}

	/** Open it in the browser. It leads to the login page of the provider. */
	providerLoginUrl(provider: string): string {
		return this.url(`${API_PATHS.authProviders}/${encodeURIComponent(provider)}/login`);
	}

	/** Returns the address where the user confirms the link. */
	linkProvider(provider: string): Promise<AuthorizationUrl> {
		return this.request(
			authorizationUrlResponseSchema,
			`${API_PATHS.authProviders}/${encodeURIComponent(provider)}/link`,
			{ method: 'POST' }
		);
	}

	testProvider(provider: string, changes: SettingChanges): Promise<ProviderTestResult> {
		return this.request(
			testProviderResponseSchema,
			`${API_PATHS.authProviders}/${encodeURIComponent(provider)}/test`,
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ changes })
			}
		);
	}

	getIdentities(): Promise<LinkedIdentity[]> {
		return this.request(identitiesResponseSchema, API_PATHS.identities);
	}

	deleteIdentity(id: string): Promise<void> {
		return this.requestNoContent(`${API_PATHS.identities}/${encodeURIComponent(id)}`, {
			method: 'DELETE'
		});
	}

	getSettings(): Promise<ServerSettings> {
		return this.request(settingsResponseSchema, API_PATHS.settings);
	}

	updateSettings(changes: SettingChanges): Promise<ServerSettings> {
		return this.request(settingsResponseSchema, API_PATHS.settings, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ changes })
		});
	}

	getCurrentUser(): Promise<User> {
		return this.request(userResponseSchema, `${API_PATHS.users}/me`);
	}

	getUsers(): Promise<User[]> {
		return this.request(usersResponseSchema, API_PATHS.users);
	}

	createUser(input: CreateUserInput): Promise<User> {
		return this.request(userResponseSchema, API_PATHS.users, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(input)
		});
	}

	updateUser(id: string, input: UpdateUserInput): Promise<User> {
		return this.request(userResponseSchema, `${API_PATHS.users}/${encodeURIComponent(id)}`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(input)
		});
	}

	resetUserPassword(id: string, input: ResetUserPasswordInput): Promise<void> {
		return this.requestNoContent(`${API_PATHS.users}/${encodeURIComponent(id)}/password`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(input)
		});
	}

	/** One page of the documents that match all conditions of the filter. */
	getDocumentPage(
		filter: DocumentFilter,
		{ cursor, limit }: DocumentPageOptions = {}
	): Promise<DocumentPage> {
		const params = documentFilterToParams(filter);
		if (cursor) params.set('cursor', cursor);
		if (limit) params.set('limit', String(limit));
		const timeZone = localTimeZone();
		if (timeZone) params.set('timeZone', timeZone);
		return this.request(
			documentPageResponseSchema,
			`${API_PATHS.documents}/filter?${params.toString()}`
		);
	}

	/** The years of the documents that match the filter, newest first. */
	getDocumentYears(filter: DocumentFilter): Promise<DocumentYear[]> {
		const params = documentFilterToParams(filter);
		const timeZone = localTimeZone();
		if (timeZone) params.set('timeZone', timeZone);
		return this.request(
			documentYearsResponseSchema,
			`${API_PATHS.documents}/filter/years?${params.toString()}`
		);
	}

	getDocument(id: string): Promise<DocumentDetails> {
		return this.request(documentResponseSchema, `${API_PATHS.documents}/${encodeURIComponent(id)}`);
	}

	searchDocuments(query: string): Promise<SearchResult[]> {
		const search = new URLSearchParams({ q: query });
		return this.request(
			documentSearchResultsResponseSchema,
			`${API_PATHS.documents}/search?${search}`
		);
	}

	updateDocument(id: string, input: UpdateDocumentInput): Promise<DocumentDetails> {
		return this.request(
			documentResponseSchema,
			`${API_PATHS.documents}/${encodeURIComponent(id)}`,
			{
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(input)
			}
		);
	}

	getTags(): Promise<Tag[]> {
		return this.request(tagsResponseSchema, API_PATHS.tags);
	}

	createTag(input: CreateTagInput): Promise<Tag> {
		return this.request(tagResponseSchema, API_PATHS.tags, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(input)
		});
	}

	updateTag(id: string, input: UpdateTagInput): Promise<Tag> {
		return this.request(tagResponseSchema, `${API_PATHS.tags}/${encodeURIComponent(id)}`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(input)
		});
	}

	/** Also removes the tag from all documents. */
	deleteTag(id: string): Promise<void> {
		return this.requestNoContent(`${API_PATHS.tags}/${encodeURIComponent(id)}`, {
			method: 'DELETE'
		});
	}

	getSavedSearches(): Promise<SavedSearch[]> {
		return this.request(savedSearchesResponseSchema, API_PATHS.savedSearches);
	}

	createSavedSearch(input: CreateSavedSearchInput): Promise<SavedSearch> {
		return this.request(savedSearchResponseSchema, API_PATHS.savedSearches, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(input)
		});
	}

	updateSavedSearch(id: string, input: UpdateSavedSearchInput): Promise<SavedSearch> {
		return this.request(
			savedSearchResponseSchema,
			`${API_PATHS.savedSearches}/${encodeURIComponent(id)}`,
			{
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(input)
			}
		);
	}

	deleteSavedSearch(id: string): Promise<void> {
		return this.requestNoContent(`${API_PATHS.savedSearches}/${encodeURIComponent(id)}`, {
			method: 'DELETE'
		});
	}

	/** What is in the folders. A folder is a saved search. */
	getFolderContents(): Promise<FolderContent[]> {
		const timeZone = localTimeZone();
		const params = new URLSearchParams(timeZone ? { timeZone } : {});
		return this.request(
			savedSearchContentsResponseSchema,
			`${API_PATHS.savedSearches}/contents?${params.toString()}`
		);
	}

	/** Gives the document the tags of the folder. */
	addToFolder(id: string, documentId: string): Promise<AddToFolderResult> {
		return this.request(
			addToSavedSearchResponseSchema,
			`${API_PATHS.savedSearches}/${encodeURIComponent(id)}/documents`,
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ documentId, timeZone: localTimeZone() })
			}
		);
	}

	/** Moves the document to the trash. */
	deleteDocument(id: string): Promise<void> {
		return this.requestNoContent(`${API_PATHS.documents}/${encodeURIComponent(id)}`, {
			method: 'DELETE'
		});
	}

	getTrashedDocuments(): Promise<TrashedDocument[]> {
		return this.request(trashedDocumentsResponseSchema, API_PATHS.trash);
	}

	restoreDocument(id: string): Promise<void> {
		return this.requestNoContent(`${API_PATHS.trash}/${encodeURIComponent(id)}/restore`, {
			method: 'POST'
		});
	}

	deleteDocumentPermanently(id: string): Promise<void> {
		return this.requestNoContent(`${API_PATHS.trash}/${encodeURIComponent(id)}`, {
			method: 'DELETE'
		});
	}

	/** Permanently deletes all documents in the trash. */
	emptyTrash(): Promise<void> {
		return this.requestNoContent(API_PATHS.trash, { method: 'DELETE' });
	}

	/** Runs the failed processing steps of the document again. */
	retryProcessing(id: string): Promise<void> {
		return this.requestNoContent(`${API_PATHS.documents}/${encodeURIComponent(id)}/retry`, {
			method: 'POST'
		});
	}

	getThumbnail(id: string, signal?: AbortSignal): Promise<Blob> {
		return this.requestBlob(`${API_PATHS.documents}/${encodeURIComponent(id)}/thumbnail`, {
			signal
		});
	}

	downloadOriginal(id: string): Promise<Blob> {
		return this.requestBlob(`${API_PATHS.documents}/${encodeURIComponent(id)}/file`);
	}

	downloadArchive(id: string): Promise<Blob> {
		return this.requestBlob(`${API_PATHS.documents}/${encodeURIComponent(id)}/archive`);
	}

	uploadDocument(file: File, options: UploadDocumentOptions): Promise<UploadResult> {
		const formData = new FormData();
		formData.append('documentData', file);
		formData.append(
			'fileCreatedAt',
			options.fileCreatedAt ?? new Date(file.lastModified).toISOString()
		);

		if (options.onProgress) {
			return this.uploadWithProgress(file, formData, options);
		}

		return this.request(documentUploadResponseSchema, API_PATHS.documents, {
			method: 'POST',
			headers: this.uploadHeaders(file, options.checksum),
			body: formData,
			signal: options.signal
		});
	}

	thumbnailUrl(id: string): string {
		return this.url(`${API_PATHS.documents}/${encodeURIComponent(id)}/thumbnail`);
	}

	archiveUrl(id: string): string {
		return this.url(`${API_PATHS.documents}/${encodeURIComponent(id)}/archive`);
	}

	downloadUrl(id: string): string {
		return this.url(`${API_PATHS.documents}/${encodeURIComponent(id)}/file`);
	}

	eventStreamUrl(): string {
		return this.url(API_PATHS.events);
	}

	private async request<T>(
		schema: ResponseSchema<T>,
		path: string,
		init: RequestInit = {}
	): Promise<T> {
		const response = await this.send(path, init);
		return schema.parse(await response.json());
	}

	private async requestNoContent(path: string, init: RequestInit = {}): Promise<void> {
		const response = await this.send(path, init);
		if (response.status !== 204) {
			throw new ApiError(response.status, 'Expected an empty response');
		}
	}

	private async requestBlob(path: string, init: RequestInit = {}): Promise<Blob> {
		const response = await this.send(path, init, '*/*');
		return await response.blob();
	}

	/** Sends a request and renews the session if needed. Throws if it fails. */
	private async send(
		path: string,
		init: RequestInit,
		accept = 'application/json'
	): Promise<Response> {
		const attempt = () => {
			const headers = new Headers(init.headers);
			headers.set('Accept', accept);
			this.applyAuthorization(headers);
			return this.fetcher(this.url(path), { ...init, headers });
		};

		await this.keepSessionAlive();
		let response = await attempt();
		if (response.status === 401 && this.accessToken()) {
			if ((await this.refreshSession()) === 'renewed') response = await attempt();
		}

		if (!response.ok) throw await this.toApiError(response);
		return response;
	}

	private async requestNewToken(): Promise<SessionState> {
		try {
			const response = await this.fetcher(this.url(API_PATHS.refresh), {
				method: 'POST',
				headers: { Accept: 'application/json' }
			});
			if (response.status === 401) {
				clearAccessToken();
				return 'ended';
			}
			if (!response.ok) return 'unavailable';
			const { accessToken } = accessTokenResponseSchema.parse(await response.json());
			const previous = this.accessToken();
			if (previous && isOtherUser(previous, accessToken)) {
				clearAccessToken();
				setAccessToken(accessToken);
				this.onUserSwitched();
				return 'switched';
			}
			setAccessToken(accessToken);
			return 'renewed';
		} catch {
			return 'unavailable';
		}
	}

	private async uploadWithProgress(
		file: File,
		body: FormData,
		options: UploadDocumentOptions
	): Promise<UploadResult> {
		if (typeof XMLHttpRequest === 'undefined') {
			throw new Error('Upload progress is only available in the browser');
		}
		await this.keepSessionAlive();

		return new Promise<UploadResult>((resolve, reject) => {
			const request = new XMLHttpRequest();
			request.open('POST', this.url(API_PATHS.documents));

			for (const [name, value] of Object.entries(this.uploadHeaders(file, options.checksum))) {
				request.setRequestHeader(name, value);
			}
			const accessToken = this.accessToken();
			if (accessToken) request.setRequestHeader('Authorization', `Bearer ${accessToken}`);

			request.upload.addEventListener('progress', (event) => {
				if (event.lengthComputable) {
					options.onProgress?.(Math.round((event.loaded / event.total) * 100));
				}
			});

			request.addEventListener('load', () => {
				const payload = this.parseTextPayload(request.responseText);

				if (request.status >= 200 && request.status < 300) {
					resolve(documentUploadResponseSchema.parse(payload));
					return;
				}

				// Ends the login only if the session is really over.
				if (request.status === 401) void this.refreshSession();
				reject(this.apiErrorFromPayload(request.status, request.statusText, payload));
			});
			request.addEventListener('error', () => reject(new Error('Network request failed')));
			request.addEventListener('abort', () =>
				reject(new DOMException('The upload was aborted', 'AbortError'))
			);

			if (options.signal) {
				if (options.signal.aborted) {
					request.abort();
					return;
				}
				options.signal.addEventListener('abort', () => request.abort(), { once: true });
			}

			request.send(body);
		});
	}

	private uploadHeaders(file: File, checksum: string): Record<string, string> {
		return {
			'x-arcivo-checksum': checksum,
			'x-arcivo-filename': encodeURIComponent(file.name)
		};
	}

	private applyAuthorization(headers: Headers): void {
		const accessToken = this.accessToken();
		if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
	}

	private url(path: string): string {
		return `${this.baseUrl}/${path.replace(/^\/+/, '')}`;
	}

	private async toApiError(response: Response): Promise<ApiError> {
		const contentType = response.headers.get('content-type') ?? '';
		const payload = contentType.includes('application/json')
			? await response.json().catch(() => undefined)
			: await response.text().catch(() => undefined);

		return this.apiErrorFromPayload(response.status, response.statusText, payload);
	}

	private apiErrorFromPayload(status: number, statusText: string, payload: unknown): ApiError {
		const parsedPayload = apiErrorResponseSchema.safeParse(payload);
		const apiPayload = parsedPayload.success ? parsedPayload.data : undefined;
		const message = Array.isArray(apiPayload?.message)
			? apiPayload.message.join(', ')
			: apiPayload?.message;

		// HTTP/2 has no status text, so it can be empty.
		return new ApiError(
			status,
			message || apiPayload?.error || statusText || 'Unbekannter Fehler',
			payload
		);
	}

	private parseTextPayload(value: string): unknown {
		if (!value) return undefined;

		try {
			return JSON.parse(value);
		} catch {
			return value;
		}
	}
}

export function createApiClient(options?: ApiClientOptions): ArcivoApi {
	return new ArcivoApi(options);
}
