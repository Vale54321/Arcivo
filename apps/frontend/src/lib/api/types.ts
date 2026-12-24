import type {
	AccessTokenResponse,
	AuthorizationUrlResponse,
	CreateSavedSearchRequest,
	CreateFolderRequest,
	CreateTagRequest,
	CreateUserRequest,
	DocumentCustomField,
	DocumentFilter,
	DocumentMatchType,
	DocumentPageResponse,
	DocumentResponse,
	DocumentSearchResultResponse,
	DocumentSort,
	DocumentSummaryResponse,
	DocumentTagResponse,
	DocumentType,
	DocumentUploadResponse,
	DocumentUploadStatus,
	FilteredDocumentResponse,
	IdentityResponse,
	LoginOptionsResponse,
	ResetUserPasswordRequest,
	SavedSearchResponse,
	SerializedBuffer,
	SettingChanges,
	SettingsResponse,
	TestProviderResponse,
	FolderResponse,
	TagColor,
	TagResponse,
	TrashedDocumentResponse,
	UpdateDocumentRequest,
	UpdateSavedSearchRequest,
	UpdateFolderRequest,
	UpdateTagRequest,
	UpdateUserRequest,
	UserResponse
} from '@arcivo/api-contracts';

// Compatibility names for UI code; serialized shapes come from the contract package.
export type Document = DocumentSummaryResponse;
export type DocumentDetails = DocumentResponse;
export type TrashedDocument = TrashedDocumentResponse;
export type SearchResult = DocumentSearchResultResponse;
export type FilteredDocument = FilteredDocumentResponse;
export type DocumentPage = DocumentPageResponse;
export type SavedSearch = SavedSearchResponse;
export type CreateSavedSearchInput = CreateSavedSearchRequest;
export type UpdateSavedSearchInput = UpdateSavedSearchRequest;
export type UploadResult = DocumentUploadResponse;
export type UploadStatus = DocumentUploadStatus;
export type MatchType = DocumentMatchType;
export type Tag = TagResponse;
export type DocumentTag = DocumentTagResponse;
export type CreateTagInput = CreateTagRequest;
export type UpdateTagInput = UpdateTagRequest;
export type Folder = FolderResponse;
export type CreateFolderInput = CreateFolderRequest;
export type UpdateFolderInput = UpdateFolderRequest;
export type UpdateDocumentInput = UpdateDocumentRequest;
export type User = UserResponse;
export type CreateUserInput = CreateUserRequest;
export type UpdateUserInput = UpdateUserRequest;
export type ResetUserPasswordInput = ResetUserPasswordRequest;
export type AuthorizationUrl = AuthorizationUrlResponse;
export type LinkedIdentity = IdentityResponse;
export type LoginOptions = LoginOptionsResponse;
export type ProviderTestResult = TestProviderResponse;
export type ServerSettings = SettingsResponse;
export type {
	AccessTokenResponse,
	DocumentCustomField,
	DocumentFilter,
	DocumentSort,
	DocumentType,
	SerializedBuffer,
	SettingChanges,
	TagColor
};

export interface DocumentPageOptions {
	/** The last document of the previous page. */
	cursor?: string;
	limit?: number;
}

/** Browser transport options; these are not serialized as an API JSON payload. */
export interface UploadDocumentOptions {
	/** Where a new document goes. */
	folderId?: string;
	checksum: string;
	fileCreatedAt?: string;
	onProgress?: (percent: number) => void;
	signal?: AbortSignal;
}
