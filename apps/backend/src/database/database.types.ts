import type { DocumentCustomField, TagColor } from '@arcivo/api-contracts';
import { ColumnType, Generated, Insertable, Selectable, Updateable } from 'kysely';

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

  textContent: string | null;

  /** Set while the document is in the trash. */
  deletedAt: Generated<Date | null>;

  title: Generated<string | null>;
  /** A calendar date such as `2026-12-24`, see `DatabaseModule`. */
  documentDate: Generated<string | null>;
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
  passwordHash: string;

  createdAt: Generated<Date>;
  updatedAt: Generated<Date>;
}

export type UserEntity = Omit<Selectable<UserTable>, 'passwordHash'>;
export type UserCredentialsEntity = Pick<
  Selectable<UserTable>,
  'id' | 'email' | 'displayName' | 'isAdmin' | 'passwordHash'
>;
export type NewUser = Insertable<UserTable>;
export type UserUpdate = Updateable<UserTable>;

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

export interface DocumentTagTable {
  documentId: string;
  tagId: string;
}

export interface Database {
  documents: DocumentTable;
  documentTags: DocumentTagTable;
  tags: TagTable;
  users: UserTable;
}
