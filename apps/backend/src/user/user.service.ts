import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseError } from 'pg';
import { syncedAdminGroup } from 'auth/providers/oidc/oidc-admins';
import { SessionService } from 'auth/sessions/session.service';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';
import { SettingsService } from 'settings/settings.service';
import { UserCredentialsEntity, UserEntity } from 'database/database.types';
import type {
  CreateUserRequest,
  ResetUserPasswordRequest,
  UpdateUserRequest,
  UserResponse,
} from '@arcivo/api-contracts';
import { PasswordService } from './password.service';
import { UpdateUserData, UserRepository } from './user.repository';

const POSTGRES_ERROR_CODE = {
  uniqueViolation: '23505',
  checkViolation: '23514',
} as const;
const LAST_ADMIN_CONSTRAINT = 'users_require_admin';

@Injectable()
export class UserService extends BaseService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly passwordService: PasswordService,
    private readonly sessionService: SessionService,
    private readonly settings: SettingsService,
    loggingService: LoggingService,
  ) {
    super(loggingService);
  }

  async create(dto: CreateUserRequest): Promise<UserResponse> {
    try {
      const user = await this.userRepository.create({
        email: this.normalizeEmail(dto.email),
        displayName: dto.displayName.trim(),
        passwordHash: await this.passwordService.hash(dto.password),
      });
      this.logger.log(`Created user ${user.id}`);
      return this.toResponse(user);
    } catch (error) {
      this.rethrowDatabaseConflict(error);
    }
  }

  async findAll(): Promise<UserResponse[]> {
    return (await this.userRepository.findAll()).map((user) => this.toResponse(user));
  }

  async findById(id: string): Promise<UserResponse> {
    const user = await this.userRepository.findById(id);
    if (!user) throw new NotFoundException(`User ${id} not found`);
    return this.toResponse(user);
  }

  async findByEmailForAuthentication(email: string): Promise<UserCredentialsEntity | undefined> {
    return await this.userRepository.findByEmailForAuthentication(this.normalizeEmail(email));
  }

  async update(id: string, dto: UpdateUserRequest): Promise<UserResponse> {
    if (Object.keys(dto).length === 0) {
      throw new BadRequestException('At least one field must be provided');
    }

    if (dto.isAdmin !== undefined) {
      const current = await this.findById(id);
      if (current.adminManagedBy && dto.isAdmin !== current.isAdmin) {
        throw new ConflictException('The identity provider decides who is an administrator');
      }
    }

    const update: UpdateUserData = { ...dto };
    if (update.email) update.email = this.normalizeEmail(update.email);
    if (update.displayName) update.displayName = update.displayName.trim();
    return await this.save(id, update);
  }

  /** Applies what the identity provider says about the role. */
  async syncAdmin(id: string, isAdmin: boolean): Promise<UserResponse> {
    return await this.save(id, { isAdmin });
  }

  async resetPassword(id: string, dto: ResetUserPasswordRequest): Promise<void> {
    const user = await this.userRepository.updatePasswordHash(
      id,
      await this.passwordService.hash(dto.password),
    );
    if (!user) throw new NotFoundException(`User ${id} not found`);
    // Somebody who knew the old password must not stay logged in.
    await this.sessionService.endAllForUser(id);

    this.logger.log(`Reset password for user ${id}`);
  }

  private async save(id: string, data: UpdateUserData): Promise<UserResponse> {
    try {
      const user = await this.userRepository.update(id, { ...data, updatedAt: new Date() });

      if (!user) throw new NotFoundException(`User ${id} not found`);

      this.logger.log(`Updated user ${id}`);
      return this.toResponse(user);
    } catch (error) {
      this.rethrowDatabaseConflict(error);
    }
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private toResponse(user: UserEntity): UserResponse {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      isAdmin: user.isAdmin,
      hasPassword: user.hasPassword,
      identityProviders: user.identityProviders,
      pictureUrl: user.pictureUrl,
      adminManagedBy:
        user.identityProviders.includes('oidc') && syncedAdminGroup(this.settings.all())
          ? 'oidc'
          : null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }

  private rethrowDatabaseConflict(error: unknown): never {
    if (error instanceof DatabaseError) {
      if (error.code === POSTGRES_ERROR_CODE.uniqueViolation) {
        throw new ConflictException('A user with this email already exists');
      }
      if (
        error.code === POSTGRES_ERROR_CODE.checkViolation &&
        error.constraint === LAST_ADMIN_CONSTRAINT
      ) {
        throw new ConflictException('At least one administrator with a password is required');
      }
    }
    throw error;
  }
}
