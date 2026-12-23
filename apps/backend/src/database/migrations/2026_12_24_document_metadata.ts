import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('documents')
    .addColumn('title', 'varchar(255)')
    .addColumn('document_date', 'date')
    .addColumn('notes', 'text')
    .addColumn('custom_fields', 'jsonb', (col) => col.notNull().defaultTo(sql`'[]'::jsonb`))
    .execute();

  await db.schema
    .createTable('tags')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('owner_id', 'uuid', (col) =>
      col.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('name', 'varchar(50)', (col) => col.notNull())
    .addColumn('color', 'varchar(20)', (col) => col.notNull())
    .addColumn('description', 'varchar(200)')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute();

  await db.schema
    .createIndex('tags_owner_name_unique_idx')
    .on('tags')
    .expression(sql`owner_id, lower(name)`)
    .unique()
    .execute();

  await db.schema
    .createTable('document_tags')
    .addColumn('document_id', 'uuid', (col) =>
      col.notNull().references('documents.id').onDelete('cascade'),
    )
    .addColumn('tag_id', 'uuid', (col) => col.notNull().references('tags.id').onDelete('cascade'))
    .addPrimaryKeyConstraint('document_tags_pk', ['document_id', 'tag_id'])
    .execute();

  await db.schema
    .createIndex('document_tags_tag_id_idx')
    .on('document_tags')
    .column('tag_id')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('document_tags').execute();
  await db.schema.dropTable('tags').execute();
  await db.schema
    .alterTable('documents')
    .dropColumn('title')
    .dropColumn('document_date')
    .dropColumn('notes')
    .dropColumn('custom_fields')
    .execute();
}
