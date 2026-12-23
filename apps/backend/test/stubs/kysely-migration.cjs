// Jest cannot load the ESM-only package. Unit tests run no migrations.
module.exports = { FileMigrationProvider: class {}, Migrator: class {} };
