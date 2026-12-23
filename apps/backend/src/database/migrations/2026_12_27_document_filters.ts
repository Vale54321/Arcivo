import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  // Old rows could lack the upload date. The list is sorted by it, and rows
  // without a value would be lost between two pages.
  await sql`UPDATE documents SET created_at = file_created_at WHERE created_at IS NULL`.execute(db);
  await db.schema
    .alterTable('documents')
    .alterColumn('created_at', (col) => col.setNotNull())
    .execute();

  // The date that is shown for a document. A generated column must not depend on
  // the time zone of the server, so the file date is read in UTC.
  await sql`
    ALTER TABLE documents ADD COLUMN effective_date date NOT NULL
      GENERATED ALWAYS AS (coalesce(document_date, (file_created_at AT TIME ZONE 'UTC')::date)) STORED
  `.execute(db);

  // One index for each order of the list. PostgreSQL reads them in both directions.
  for (const [name, columns] of [
    ['date', 'effective_date, created_at, id'],
    ['uploaded', 'created_at, id'],
    ['title', 'lower(coalesce(title, name)), id'],
    ['size', 'size, id'],
  ]) {
    await sql`
      CREATE INDEX ${sql.id(`documents_owner_${name}_idx`)} ON documents (owner_id, ${sql.raw(columns)})
        WHERE deleted_at IS NULL
    `.execute(db);
  }

  // Trigram indexes find text in the middle of a value without reading every document.
  await sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`.execute(db);
  await sql`
    CREATE FUNCTION document_custom_fields_text(fields jsonb) RETURNS text
      LANGUAGE sql IMMUTABLE PARALLEL SAFE
      RETURN (
        SELECT string_agg((field->>'name') || E'\n' || (field->>'value'), E'\n')
        FROM jsonb_array_elements(fields) AS field
      )
  `.execute(db);
  await sql`
    CREATE INDEX documents_search_idx ON documents USING gin (
      title gin_trgm_ops,
      name gin_trgm_ops,
      notes gin_trgm_ops,
      text_content gin_trgm_ops,
      document_custom_fields_text(custom_fields) gin_trgm_ops
    ) WHERE deleted_at IS NULL
  `.execute(db);

  await db.schema
    .createTable('saved_searches')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('owner_id', 'uuid', (col) =>
      col.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('name', 'varchar(100)', (col) => col.notNull())
    .addColumn('filter', 'jsonb', (col) => col.notNull())
    .addColumn('pinned', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema
    .createIndex('saved_searches_owner_name_unique_idx')
    .on('saved_searches')
    .expression(sql`owner_id, lower(name)`)
    .unique()
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('saved_searches').execute();
  await db.schema.dropIndex('documents_search_idx').execute();
  await sql`DROP FUNCTION document_custom_fields_text(jsonb)`.execute(db);
  for (const name of ['date', 'uploaded', 'title', 'size']) {
    await db.schema.dropIndex(`documents_owner_${name}_idx`).execute();
  }
  await db.schema.alterTable('documents').dropColumn('effective_date').execute();
  await db.schema
    .alterTable('documents')
    .alterColumn('created_at', (col) => col.dropNotNull())
    .execute();
}
