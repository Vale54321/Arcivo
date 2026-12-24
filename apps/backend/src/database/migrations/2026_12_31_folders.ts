import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('folders')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('owner_id', 'uuid', (col) =>
      col.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('parent_id', 'uuid', (col) => col.references('folders.id').onDelete('cascade'))
    .addColumn('name', 'varchar(50)', (col) => col.notNull())
    .addColumn('color', 'varchar(20)', (col) => col.notNull())
    .addColumn('pinned', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute();

  // Names are unique within a folder. NULL values never equal each other, so the
  // folders at the top need a stand-in for their parent.
  await db.schema
    .createIndex('folders_owner_parent_name_unique_idx')
    .on('folders')
    .expression(
      sql`owner_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name)`,
    )
    .unique()
    .execute();
  await db.schema.createIndex('folders_parent_id_idx').on('folders').column('parent_id').execute();

  // Deleting a folder keeps its documents, also those in the trash.
  await db.schema
    .alterTable('documents')
    .addColumn('folder_id', 'uuid', (col) => col.references('folders.id').onDelete('set null'))
    .execute();
  await db.schema
    .createIndex('documents_folder_id_idx')
    .on('documents')
    .column('folder_id')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('documents').dropColumn('folder_id').execute();
  await db.schema.dropTable('folders').execute();
}
