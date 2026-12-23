import { configValidationSchema } from '../config.schema';

const required = { DB_PASSWORD: 'secret', JWT_SECRET: 'x'.repeat(32) };

describe('TRASH_RETENTION_DAYS', () => {
  it.each([
    [undefined, 30],
    ['0', 0],
    ['36500', 36500],
  ])('accepts %s', (value, expected) => {
    const result = configValidationSchema.validate({ ...required, TRASH_RETENTION_DAYS: value });

    expect(result.error).toBeUndefined();
    expect(result.value).toMatchObject({ TRASH_RETENTION_DAYS: expected });
  });

  // Larger values would overflow the calculated purge date.
  it.each(['-1', '1.5', '36501'])('rejects %s', (value) => {
    const result = configValidationSchema.validate({ ...required, TRASH_RETENTION_DAYS: value });

    expect(result.error).toBeDefined();
  });
});
