import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  // One row for each processing step of a document, with its current state.
  await db.schema
    .createTable('document_tasks')
    .addColumn('document_id', 'uuid', (col) =>
      col.notNull().references('documents.id').onDelete('cascade'),
    )
    .addColumn('type', 'varchar(20)', (col) => col.notNull())
    .addColumn('status', 'varchar(20)', (col) => col.notNull())
    .addColumn('attempts', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('error', 'text')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('document_tasks_pkey', ['document_id', 'type'])
    .addCheckConstraint(
      'document_tasks_type_check',
      sql`type IN ('conversion', 'thumbnail', 'text')`,
    )
    .addCheckConstraint(
      'document_tasks_status_check',
      sql`status IN ('queued', 'active', 'completed', 'failed')`,
    )
    .execute();

  // Almost all tasks are completed, so this index stays small.
  await db.schema
    .createIndex('document_tasks_unfinished_idx')
    .on('document_tasks')
    .columns(['status', 'document_id'])
    .where(sql.ref('status'), '!=', sql.lit('completed'))
    .execute();

  // Nobody noticed until now when the text extraction failed. These tasks have no
  // job, so the recovery at the start of the backend runs them again. It also finds
  // the documents without a thumbnail.
  await sql`
    INSERT INTO document_tasks (document_id, type, status, created_at, updated_at)
    SELECT id, 'text', 'queued', created_at, created_at FROM documents
    WHERE has_thumbnail AND text_content IS NULL
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('document_tasks').execute();
}
