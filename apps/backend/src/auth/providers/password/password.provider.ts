import { ForbiddenException, Injectable } from '@nestjs/common';
import { SettingsService } from 'settings/settings.service';
import { PasswordService } from 'user/password.service';
import { UserService } from 'user/user.service';
import type {
  AuthenticationResult,
  Credentials,
  CredentialsAuthProvider,
} from '../auth-provider.interface';

const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,p=4,t=3$/nCF7yxUaMMlTjcEon0smA$wtS04jbhulPEGPH8uMeXSyA2mAdH9R6NC8mgoYfB/SM';

/** Accounts whose password is stored in Arcivo. */
@Injectable()
export class PasswordAuthProvider implements CredentialsAuthProvider {
  readonly id = 'password';
  readonly kind = 'credentials';

  constructor(
    private readonly userService: UserService,
    private readonly passwordService: PasswordService,
    private readonly settings: SettingsService,
  ) {}

  /** Always on, so that administrators can log in if everything else fails. */
  isEnabled(): boolean {
    return true;
  }

  allowsRegistration(): boolean {
    return false;
  }

  async authenticate({ email, password }: Credentials): Promise<AuthenticationResult | null> {
    const user = await this.userService.findByEmailForAuthentication(email);
    // Takes the same time for unknown users and users without a password.
    const isPasswordValid = await this.passwordService.verify(
      user?.passwordHash || DUMMY_PASSWORD_HASH,
      password,
    );
    if (!user?.passwordHash || !isPasswordValid) return null;

    if (!user.isAdmin && !this.settings.get('auth.passwordLoginEnabled')) {
      throw new ForbiddenException('Only administrators can log in with a password');
    }
    return { kind: 'user', userId: user.id };
  }
}
