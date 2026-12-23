export { ApiError, ArcivoApi, createApiClient } from './client';
export type { ApiClientOptions, FetchLike, SessionState } from './client';
export type {
	Document,
	AccessTokenResponse,
	CreateTagInput,
	CreateUserInput,
	DocumentCustomField,
	DocumentDetails,
	DocumentTag,
	LinkedIdentity,
	LoginOptions,
	MatchType,
	SearchResult,
	SerializedBuffer,
	ServerSettings,
	SettingChanges,
	Tag,
	TagColor,
	TrashedDocument,
	UpdateDocumentInput,
	UpdateTagInput,
	UploadDocumentOptions,
	UploadResult,
	UploadStatus,
	User,
	UpdateUserInput,
	ResetUserPasswordInput
} from './types';

import { createApiClient } from './client';

/**
 * Browser-ready client. In a SvelteKit load function, prefer:
 * `createApiClient({ fetch })`.
 */
export const api = createApiClient();
