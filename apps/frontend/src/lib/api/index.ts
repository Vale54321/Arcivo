export { ApiError, ArcivoApi, createApiClient } from './client';
export type { ApiClientOptions, FetchLike, SessionState } from './client';
export type {
	Document,
	AccessTokenResponse,
	CreateSavedSearchInput,
	CreateTagInput,
	CreateUserInput,
	DocumentCustomField,
	DocumentDetails,
	DocumentFilter,
	DocumentPage,
	DocumentSort,
	DocumentTag,
	DocumentTagCounts,
	DocumentType,
	FilteredDocument,
	LinkedIdentity,
	LoginOptions,
	MatchType,
	SavedSearch,
	SearchResult,
	SerializedBuffer,
	ServerSettings,
	SettingChanges,
	Tag,
	TagColor,
	TrashedDocument,
	UpdateDocumentInput,
	UpdateSavedSearchInput,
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
