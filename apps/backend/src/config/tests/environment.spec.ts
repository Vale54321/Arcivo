import { loadEnvironment } from '../environment';

const required = { ARCIVO_DB_PASSWORD: 'secret', ARCIVO_JWT_SECRET: 'x'.repeat(32) };

describe(loadEnvironment.name, () => {
  const warn = jest.fn();
  const load = (environment: Record<string, unknown>) => loadEnvironment(environment, { warn });

  beforeEach(() => warn.mockReset());

  it('converts values and fills in defaults', () => {
    expect(load({ ...required, ARCIVO_DB_PORT: '5433' })).toMatchObject({
      ARCIVO_DB_PORT: 5433,
      ARCIVO_REDIS_HOST: 'localhost',
      ARCIVO_UI_CONFIG_DISABLED: false,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('accepts the names of earlier versions and says what to use instead', () => {
    const environment = load({
      DB_PASSWORD: 'old',
      JWT_SECRET: 'y'.repeat(32),
      PORT: '8080',
      TRASH_RETENTION_DAYS: '14',
    });

    expect(environment).toMatchObject({
      ARCIVO_DB_PASSWORD: 'old',
      ARCIVO_JWT_SECRET: 'y'.repeat(32),
      ARCIVO_PORT: 8080,
      ARCIVO_TRASH_RETENTION_DAYS: '14',
    });
    expect(warn).toHaveBeenCalledWith(
      'TRASH_RETENTION_DAYS is deprecated. Use ARCIVO_TRASH_RETENTION_DAYS instead.',
    );
  });

  it('prefers the new name', () => {
    expect(load({ ...required, DB_PASSWORD: 'old' })).toMatchObject({
      ARCIVO_DB_PASSWORD: 'secret',
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('treats an empty variable as not set', () => {
    expect(load({ ...required, ARCIVO_PORT: '', PORT: '8080' })).toMatchObject({
      ARCIVO_PORT: 8080,
    });
    expect(load({ ...required, ARCIVO_OIDC_NAME: '' })).not.toHaveProperty('ARCIVO_OIDC_NAME');
  });

  it('warns about unknown variables', () => {
    load({ ...required, ARCIVO_OIDC_CLIENTID: 'typo' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ARCIVO_OIDC_CLIENTID'));
  });

  it('rejects a missing password and a short secret', () => {
    expect(() => load({ ARCIVO_JWT_SECRET: 'x'.repeat(32) })).toThrow('ARCIVO_DB_PASSWORD');
    expect(() => load({ ...required, ARCIVO_JWT_SECRET: 'short' })).toThrow('ARCIVO_JWT_SECRET');
  });
});
