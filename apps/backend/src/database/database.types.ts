import type {
  DocumentCustomField,
  DocumentFilter,
  DocumentTaskStatus,
  DocumentTaskType,
  TagColor,
} from '@arcivo/api-contracts';
import { ColumnType, Generated, GeneratedAlways, Insertable, Selectable, Updateable } from 'kysely';

export interface DocumentTable {
  id: Generated<string>;

  checksum: Buffer;

  name: string;
  extension: string;
  size: number;
  mimeType: string;

  ownerId: string;

  fileCreatedAt: Date;
  createdAt: Generated<Date>;

  hasThumbnail: Generated<boolean>;

  /** Null while the document is not filed. */
  folderId: Generated<string | null>;

  textContent: string | null;

  /** Set while the document is in the trash. */
  deletedAt: Generated<Date | null>;

  title: Generated<string | null>;
  /** A calendar date such as `2026-12-24`, see `DatabaseModule`. */
  documentDate: Generated<string | null>;
  /** The document date, or the date of the file if there is none. */
  effectiveDate: GeneratedAlways<string>;
  notes: Generated<string | null>;
  /** Written as a JSON string, because pg turns arrays into PostgreSQL arrays. */
  customFields: ColumnType<DocumentCustomField[], string | undefined, string>;
}

export type DocumentEntity = Selectable<DocumentTable>;
export type NewDocument = Insertable<DocumentTable>;
export type DocumentUpdate = Updateable<DocumentTable>;

export interface UserTable {
  id: Generated<string>;

  email: string;
  displayName: string;
  isAdmin: Generated<boolean>;
  /** Null for users who only log in with an identity provider. */
  passwordHash: string | null;

  createdAt: Generated<Date>;
  updatedAt: Generated<Date>;
}

export type UserEntity = Omit<Selectable<UserTable>, 'passwordHash'> & {
  hasPassword: boolean;
  identityProviders: string[];
  pictureUrl: string | null;
};
export type UserCredentialsEntity = Pick<
  Selectable<UserTable>,
  'id' | 'email' | 'displayName' | 'isAdmin' | 'passwordHash'
>;
export type NewUser = Insertable<UserTable>;
export type UserUpdate = Updateable<UserTable>;

/** An account at an identity provider that a user can log in with. */
export interface UserIdentityTable {
  id: Generated<string>;
  userId: string;
  /** ID of the auth provider in Arcivo, such as `oidc`. */
  provider: string;
  issuer: string;
  subject: string;
  /** Only for display. */
  label: string | null;
  /** As of the last login. The picture itself stays at the provider. */
  pictureUrl: string | null;
  createdAt: Generated<Date>;
  lastLoginAt: Date | null;
}

export type UserIdentityEntity = Selectable<UserIdentityTable>;

export interface SessionTable {
  id: Generated<string>;
  userId: string;
  tokenHash: Buffer;
  createdAt: Generated<Date>;
  expiresAt: Date;
}

export interface SettingTable {
  key: string;
  /** JSON, or an encrypted text for secrets. */
  value: string;
  updatedAt: Generated<Date>;
}

export interface TagTable {
  id: Generated<string>;

  ownerId: string;
  name: string;
  color: TagColor;
  description: string | null;

  createdAt: Generated<Date>;
}

export type TagEntity = Selectable<TagTable>;
export type NewTag = Insertable<TagTable>;
export type TagUpdate = Updateable<TagTable>;

export interface FolderTable {
  id: Generated<string>;

  ownerId: string;
  /** Null for the folders on the shelf. */
  parentId: string | null;
  name: string;
  color: TagColor;
  pinned: Generated<boolean>;

  createdAt: Generated<Date>;
}

export type NewFolder = Insertable<FolderTable>;
export type FolderUpdate = Updateable<FolderTable>;

export interface DocumentTagTable {
  documentId: string;
  tagId: string;
}

/** The current state of one processing step of a document. */
export interface DocumentTaskTable {
  documentId: string;
  type: DocumentTaskType;
  status: DocumentTaskStatus;
  attempts: Generated<number>;
  /** The latest error. Can contain internal paths, so it is not part of the API. */
  error: string | null;
  createdAt: Generated<Date>;
  updatedAt: Generated<Date>;
}

export type DocumentTaskEntity = Selectable<DocumentTaskTable>;

export interface SavedSearchTable {
  id: Generated<string>;

  ownerId: string;
  name: string;
  filter: ColumnType<DocumentFilter, string, string>;
  pinned: Generated<boolean>;

  createdAt: Generated<Date>;
}

export type SavedSearchEntity = Selectable<SavedSearchTable>;
export type NewSavedSearch = Insertable<SavedSearchTable>;
export type SavedSearchUpdate = Updateable<SavedSearchTable>;

export interface Database {
  documents: DocumentTable;
  sessions: SessionTable;
  settings: SettingTable;
  userIdentities: UserIdentityTable;
  documentTags: DocumentTagTable;
  documentTasks: DocumentTaskTable;
  folders: FolderTable;
  savedSearches: SavedSearchTable;
  tags: TagTable;
  users: UserTable;
}
