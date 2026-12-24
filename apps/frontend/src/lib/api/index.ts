export { ApiError, ArcivoApi, createApiClient } from './client';
export type { ApiClientOptions, FetchLike, SessionState } from './client';
export type {
	Document,
	AccessTokenResponse,
	CreateSavedSearchInput,
	CreateFolderInput,
	CreateTagInput,
	CreateUserInput,
	DocumentCustomField,
	DocumentDetails,
	DocumentFilter,
	DocumentPage,
	DocumentSort,
	DocumentTag,
	DocumentType,
	FilteredDocument,
	Folder,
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
	UpdateFolderInput,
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
