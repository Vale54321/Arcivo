import { PasswordService } from '../password.service';

describe(PasswordService.name, () => {
  const service = new PasswordService();

  it('accepts only the right password', async () => {
    const hash = await service.hash('correct horse');

    expect(hash).toMatch(/^\$argon2id\$/);
    await expect(service.verify(hash, 'correct horse')).resolves.toBe(true);
    await expect(service.verify(hash, 'wrong horse')).resolves.toBe(false);
  });

  it('creates a different hash for the same password', async () => {
    await expect(service.hash('correct horse')).resolves.not.toBe(
      await service.hash('correct horse'),
    );
  });

  it('rejects a damaged hash', async () => {
    await expect(service.verify('damaged', 'correct horse')).resolves.toBe(false);
  });
});
