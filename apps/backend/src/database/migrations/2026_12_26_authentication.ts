import { Kysely, sql, type RawBuilder } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('settings')
    .addColumn('key', 'varchar(100)', (col) => col.primaryKey())
    // JSON, or an encrypted text for secrets.
    .addColumn('value', 'text', (col) => col.notNull())
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute();

  // Users of an identity provider do not need a password.
  await db.schema
    .alterTable('users')
    .alterColumn('password_hash', (col) => col.dropNotNull())
    .execute();

  await db.schema
    .createTable('user_identities')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (col) => col.notNull().references('users.id').onDelete('cascade'))
    .addColumn('provider', 'varchar(32)', (col) => col.notNull())
    // A subject is only unique within its issuer. Without the issuer, changing
    // the identity provider could log people in to the accounts of others.
    .addColumn('issuer', 'text', (col) => col.notNull())
    .addColumn('subject', 'text', (col) => col.notNull())
    .addColumn('label', 'text')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('last_login_at', 'timestamptz')
    .addUniqueConstraint('user_identities_subject_unique', ['provider', 'issuer', 'subject'])
    .addUniqueConstraint('user_identities_user_unique', ['user_id', 'provider', 'issuer'])
    .execute();

  await db.schema
    .createTable('sessions')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (col) => col.notNull().references('users.id').onDelete('cascade'))
    .addColumn('token_hash', 'bytea', (col) => col.notNull().unique())
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('expires_at', 'timestamptz', (col) => col.notNull())
    .execute();
  await db.schema.createIndex('sessions_user_id_idx').on('sessions').column('user_id').execute();
  await db.schema
    .createIndex('sessions_expires_at_idx')
    .on('sessions')
    .column('expires_at')
    .execute();

  // Only a password works while the identity provider is down or turned off.
  await replaceLastAdminGuard(db, sql`AND password_hash IS NOT NULL`);
}

export async function down(db: Kysely<any>): Promise<void> {
  await replaceLastAdminGuard(db, sql``);
  await db.schema.dropTable('sessions').execute();
  await db.schema.dropTable('user_identities').execute();
  // An empty hash matches no password.
  await sql`UPDATE users SET password_hash = '' WHERE password_hash IS NULL`.execute(db);
  await db.schema
    .alterTable('users')
    .alterColumn('password_hash', (col) => col.setNotNull())
    .execute();
  await db.schema.dropTable('settings').execute();
}

/** The trigger that calls it exists since the users were added. */
async function replaceLastAdminGuard(db: Kysely<any>, condition: RawBuilder<unknown>) {
  await sql`
    CREATE OR REPLACE FUNCTION prevent_last_admin_removal()
    RETURNS trigger AS $$
    BEGIN
      IF OLD.is_admin AND (TG_OP = 'DELETE' OR NOT NEW.is_admin) THEN
        PERFORM pg_advisory_xact_lock(hashtext('arcivo:users:admin-role'));
        IF NOT EXISTS (
          SELECT 1 FROM users WHERE is_admin AND id <> OLD.id ${condition}
        ) THEN
          RAISE EXCEPTION 'Cannot revoke the last administrator role'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'users_require_admin';
        END IF;
      END IF;
      RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
    END;
    $$ LANGUAGE plpgsql
  `.execute(db);
}
