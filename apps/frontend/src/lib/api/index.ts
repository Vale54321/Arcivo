export { ApiError, ArcivoApi, createApiClient } from './client';
export type { ApiClientOptions, FetchLike, SessionState } from './client';
export type {
	AddToFolderResult,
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
	DocumentType,
	DocumentYear,
	FilteredDocument,
	FolderContent,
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
