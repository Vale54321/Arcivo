import { ConflictException, NotFoundException } from '@nestjs/common';
import { DatabaseError } from 'pg';
import { LoggingService } from 'logging/logging.service';
import { SettingsService } from 'settings/settings.service';
import { UserService } from 'user/user.service';
import type { AuthProvider } from '../../providers/auth-provider.interface';
import { IdentityRepository } from '../identity.repository';
import { IdentityService } from '../identity.service';

jest.mock('kysely', () => ({ Kysely: class Kysely {} }));

describe(IdentityService.name, () => {
  const user = { id: 'user-1', email: 'ada@example.com', isAdmin: false, hasPassword: false };
  const identity = {
    issuer: 'https://id.example.com',
    subject: '42',
    email: 'Ada@example.com',
    displayName: 'Ada',
    pictureUrl: 'https://id.example.com/ada.png',
  };
  const key = { provider: 'oidc', issuer: identity.issuer, subject: identity.subject };
  const linked = { id: 'identity-1', userId: user.id, provider: 'oidc' };

  const repository = {
    find: jest.fn(),
    findForUser: jest.fn(),
    create: jest.fn(),
    createWithUser: jest.fn(),
    recordLogin: jest.fn(),
    delete: jest.fn(),
  };
  const users = {
    findById: jest.fn(),
    findByEmailForAuthentication: jest.fn(),
    syncAdmin: jest.fn(),
  };
  let mayRegister: boolean;
  let passwordLoginEnabled: boolean;
  let service: IdentityService;
  const provider = { id: 'oidc', allowsRegistration: () => mayRegister } as unknown as AuthProvider;

  beforeEach(() => {
    jest.resetAllMocks();
    mayRegister = true;
    passwordLoginEnabled = true;
    users.findById.mockResolvedValue(user);
    repository.createWithUser.mockResolvedValue(user.id);
    service = new IdentityService(
      repository as unknown as IdentityRepository,
      users as unknown as UserService,
      { all: () => ({}), get: () => passwordLoginEnabled } as unknown as SettingsService,
      { setContext: jest.fn(), log: jest.fn(), warn: jest.fn() } as unknown as LoggingService,
    );
  });

  it('finds the linked user, whatever the email address is now', async () => {
    repository.find.mockResolvedValue(linked);

    await expect(service.logIn(provider, { ...identity, email: 'new@example.com' })).resolves.toBe(
      user,
    );

    expect(repository.find).toHaveBeenCalledWith(key);
    expect(users.findByEmailForAuthentication).not.toHaveBeenCalled();
    expect(users.syncAdmin).not.toHaveBeenCalled();
  });

  it('takes over the picture of each login, also when it was removed', async () => {
    repository.find.mockResolvedValue(linked);

    for (const pictureUrl of ['https://id.example.com/new.png', null]) {
      await service.logIn(provider, { ...identity, pictureUrl });
      expect(repository.recordLogin).toHaveBeenLastCalledWith(linked.id, {
        label: identity.email,
        pictureUrl,
      });
    }
  });

  it('creates a user without a password', async () => {
    await expect(service.logIn(provider, identity)).resolves.toBe(user);

    expect(repository.createWithUser).toHaveBeenCalledWith(
      { email: 'ada@example.com', displayName: 'Ada', isAdmin: false },
      { ...key, label: identity.email, pictureUrl: identity.pictureUrl },
    );
  });

  it('never takes over an account with the same email address', async () => {
    users.findByEmailForAuthentication.mockResolvedValue(user);

    for (mayRegister of [true, false]) {
      await expect(service.logIn(provider, identity)).rejects.toMatchObject({
        code: 'account_exists',
      });
    }
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.createWithUser).not.toHaveBeenCalled();
  });

  it('creates nobody if registration is turned off or the address is missing', async () => {
    await expect(service.logIn(provider, { ...identity, email: null })).rejects.toMatchObject({
      code: 'email_missing',
    });
    mayRegister = false;
    await expect(service.logIn(provider, identity)).rejects.toMatchObject({
      code: 'not_registered',
    });
    expect(repository.createWithUser).not.toHaveBeenCalled();
  });

  it('updates the role, but keeps the last administrator', async () => {
    repository.find.mockResolvedValue(linked);
    const promoted = { ...user, isAdmin: true };
    users.syncAdmin.mockResolvedValue(promoted);

    await expect(service.logIn(provider, { ...identity, isAdmin: true })).resolves.toBe(promoted);
    expect(users.syncAdmin).toHaveBeenCalledWith(user.id, true);

    users.findById.mockResolvedValue(promoted);
    users.syncAdmin.mockRejectedValue(new ConflictException());
    await expect(service.logIn(provider, { ...identity, isAdmin: false })).resolves.toBe(promoted);
  });

  it('links an account once and to one user only', async () => {
    await service.link(provider, identity, user.id);
    expect(repository.create).toHaveBeenCalledTimes(1);

    repository.find.mockResolvedValue(linked);
    await service.link(provider, identity, user.id);
    expect(repository.create).toHaveBeenCalledTimes(1);
    await expect(service.link(provider, identity, 'user-2')).rejects.toMatchObject({
      code: 'already_linked',
    });

    repository.find.mockResolvedValue(undefined);
    const violation = new DatabaseError('duplicate', 0, 'error');
    violation.code = '23505';
    repository.create.mockRejectedValue(violation);
    await expect(service.link(provider, identity, user.id)).rejects.toMatchObject({
      code: 'already_linked',
    });
  });

  it.each([
    // [has a password, is administrator, password login is on, may unlink]
    [true, false, true, true],
    [false, false, true, false],
    [true, false, false, false],
    [true, true, false, true],
  ])(
    'unlinks the last account only if a password works (%s, %s, %s)',
    async (hasPassword, isAdmin, passwordLogin, allowed) => {
      passwordLoginEnabled = passwordLogin;
      users.findById.mockResolvedValue({ ...user, hasPassword, isAdmin });
      repository.findForUser.mockResolvedValue([linked]);

      const result = service.unlink(user.id, linked.id);
      if (allowed) await expect(result).resolves.toBeUndefined();
      else await expect(result).rejects.toBeInstanceOf(ConflictException);
      expect(repository.delete).toHaveBeenCalledTimes(allowed ? 1 : 0);
    },
  );

  it('does not count accounts of an earlier issuer as a way to log in', async () => {
    const newer = { ...linked, id: 'identity-2' };
    repository.findForUser.mockResolvedValue([linked, newer]);

    await expect(service.unlink(user.id, newer.id)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.unlink(user.id, linked.id)).resolves.toBeUndefined();
  });

  it('does not unlink accounts of other users', async () => {
    repository.findForUser.mockResolvedValue([]);
    await expect(service.unlink(user.id, linked.id)).rejects.toBeInstanceOf(NotFoundException);
  });
});
