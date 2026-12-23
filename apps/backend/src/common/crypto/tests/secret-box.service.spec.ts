import { ConfigService } from '@nestjs/config';
import { SecretBoxService } from '../secret-box.service';

function createBox(secret = 'a'.repeat(32)): SecretBoxService {
  return new SecretBoxService({ getOrThrow: () => secret } as unknown as ConfigService);
}

describe(SecretBoxService.name, () => {
  it('opens what it sealed, also after a restart', () => {
    const sealed = createBox().seal('Geheimnis', 'setting');

    expect(sealed).not.toContain('Geheimnis');
    expect(createBox().open(sealed, 'setting')).toBe('Geheimnis');
  });

  it('never seals the same way twice', () => {
    const box = createBox();
    expect(box.seal('x', 'setting')).not.toBe(box.seal('x', 'setting'));
  });

  it('rejects another key, another purpose and changed values', () => {
    const sealed = createBox().seal('Geheimnis', 'setting');
    const bytes = Buffer.from(sealed.split('.')[1], 'base64url');
    bytes[bytes.length - 1] ^= 1;

    expect(createBox('b'.repeat(32)).open(sealed, 'setting')).toBeNull();
    expect(createBox().open(sealed, 'login')).toBeNull();
    expect(createBox().open(`v1.${bytes.toString('base64url')}`, 'setting')).toBeNull();
    for (const broken of ['', 'v1', 'v1.', 'v1.abc', 'v2.abc', 'text']) {
      expect(createBox().open(broken, 'setting')).toBeNull();
    }
  });
});
