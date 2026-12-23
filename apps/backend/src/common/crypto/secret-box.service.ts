import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Encrypts small values that have to be readable again, such as the client
 * secret of an identity provider. The key is derived from the JWT secret, so it
 * is not in the database and a leaked database dump does not reveal them.
 */
@Injectable()
export class SecretBoxService {
  private readonly key: Buffer;

  constructor(configService: ConfigService) {
    const secret = configService.getOrThrow<string>('ARCIVO_JWT_SECRET');
    this.key = Buffer.from(hkdfSync('sha256', secret, '', 'arcivo:secret-box:v1', 32));
  }

  /**
   * `purpose` is not secret. It has to be the same when the value is opened, so
   * that an encrypted value cannot be used in another place.
   */
  seal(plaintext: string, purpose: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.key, iv).setAAD(Buffer.from(purpose));
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const payload = Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
    return `${VERSION}.${payload.toString('base64url')}`;
  }

  /** Returns null if the value was changed or sealed with another key. */
  open(sealed: string, purpose: string): string | null {
    const [version, encoded] = sealed.split('.');
    if (version !== VERSION || !encoded) return null;

    const payload = Buffer.from(encoded, 'base64url');
    if (payload.length < IV_BYTES + TAG_BYTES) return null;
    try {
      const decipher = createDecipheriv(ALGORITHM, this.key, payload.subarray(0, IV_BYTES), {
        authTagLength: TAG_BYTES,
      })
        .setAAD(Buffer.from(purpose))
        .setAuthTag(payload.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      return Buffer.concat([
        decipher.update(payload.subarray(IV_BYTES + TAG_BYTES)),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      return null;
    }
  }
}
