import { Kysely } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('documents').addColumn('deleted_at', 'timestamptz').execute();

  // Most documents are not in the trash, so the index only covers those that are.
  await db.schema
    .createIndex('document_deleted_at_idx')
    .on('documents')
    .column('deleted_at')
    .where('deleted_at', 'is not', null)
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex('document_deleted_at_idx').execute();
  await db.schema.alterTable('documents').dropColumn('deleted_at').execute();
}
