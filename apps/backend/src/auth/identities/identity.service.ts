import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseError } from 'pg';
import type { IdentityResponse, UserResponse } from '@arcivo/api-contracts';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';
import { SettingsService } from 'settings/settings.service';
import { UserService } from 'user/user.service';
import {
  ExternalLoginError,
  type AuthProvider,
  type ExternalIdentity,
} from '../providers/auth-provider.interface';
import { IdentityRepository, type IdentityProfile } from './identity.repository';

const UNIQUE_VIOLATION = '23505';

/** Connects accounts of external providers with Arcivo users. */
@Injectable()
export class IdentityService extends BaseService {
  constructor(
    private readonly repository: IdentityRepository,
    private readonly userService: UserService,
    private readonly settings: SettingsService,
    loggingService: LoggingService,
  ) {
    super(loggingService);
  }

  /** Finds the user of an identity, or creates one if the provider allows it. */
  async logIn(provider: AuthProvider, identity: ExternalIdentity): Promise<UserResponse> {
    const linked = await this.repository.find(toKey(provider, identity));
    if (linked) {
      await this.repository.recordLogin(linked.id, toProfile(identity));
      const user = await this.userService.findById(linked.userId);
      return await this.updateRole(user, identity);
    }
    return await this.register(provider, identity);
  }

  async link(provider: AuthProvider, identity: ExternalIdentity, userId: string): Promise<void> {
    const linked = await this.repository.find(toKey(provider, identity));
    if (linked?.userId === userId) return;
    if (linked) throw new ExternalLoginError('already_linked');

    try {
      await this.repository.create({
        ...toKey(provider, identity),
        userId,
        ...toProfile(identity),
      });
    } catch (error) {
      // The user already linked another account of the same provider.
      if (isUniqueViolation(error)) throw new ExternalLoginError('already_linked');
      throw error;
    }
    this.logger.log(`Linked a ${provider.id} account to user ${userId}`);
  }

  async list(userId: string): Promise<IdentityResponse[]> {
    const identities = await this.repository.findForUser(userId);
    return identities.map(({ id, provider, label, createdAt, lastLoginAt }) => ({
      id,
      provider,
      label,
      createdAt: createdAt.toISOString(),
      lastLoginAt: lastLoginAt?.toISOString() ?? null,
    }));
  }

  async unlink(userId: string, identityId: string): Promise<void> {
    const identities = await this.repository.findForUser(userId);
    if (!identities.some(({ id }) => id === identityId)) {
      throw new NotFoundException('Linked account not found');
    }

    const user = await this.userService.findById(userId);
    const canUsePassword =
      user.hasPassword && (user.isAdmin || this.settings.get('auth.passwordLoginEnabled'));
    // After a change of the issuer, only the newest account of a provider works.
    const working = new Map(identities.map(({ provider, id }) => [provider, id]));
    if (!canUsePassword && [...working.values()].every((id) => id === identityId)) {
      throw new ConflictException('This is the only way to log in to this account');
    }

    await this.repository.delete(identityId, userId);
    this.logger.log(`Unlinked an external account from user ${userId}`);
  }

  private async register(
    provider: AuthProvider,
    identity: ExternalIdentity,
  ): Promise<UserResponse> {
    const { email } = identity;
    // Not linked automatically: the address alone does not prove that both
    // accounts belong to the same person.
    if (email && (await this.userService.findByEmailForAuthentication(email))) {
      throw new ExternalLoginError('account_exists');
    }
    if (!provider.allowsRegistration(this.settings.all())) {
      throw new ExternalLoginError('not_registered');
    }
    if (!email) throw new ExternalLoginError('email_missing');

    try {
      const userId = await this.repository.createWithUser(
        {
          email: email.toLowerCase(),
          displayName: identity.displayName ?? email.split('@')[0].slice(0, 100),
          isAdmin: identity.isAdmin ?? false,
        },
        { ...toKey(provider, identity), ...toProfile(identity) },
      );
      this.logger.log(`Created user ${userId} for a ${provider.id} account`);
      return await this.userService.findById(userId);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ExternalLoginError('account_exists');
      throw error;
    }
  }

  private async updateRole(user: UserResponse, { isAdmin }: ExternalIdentity) {
    if (isAdmin === undefined || isAdmin === user.isAdmin) return user;
    try {
      return await this.userService.update(user.id, { isAdmin });
    } catch (error) {
      if (!(error instanceof ConflictException)) throw error;
      this.logger.warn(`User ${user.id} stays administrator, because no other one has a password`);
      return user;
    }
  }
}

function toKey(provider: AuthProvider, { issuer, subject }: ExternalIdentity) {
  return { provider: provider.id, issuer, subject };
}

function toProfile({ email, displayName, pictureUrl }: ExternalIdentity): IdentityProfile {
  return { label: email ?? displayName, pictureUrl };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof DatabaseError && error.code === UNIQUE_VIOLATION;
}
