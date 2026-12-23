import { HttpException, HttpStatus, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { createHash } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';

export const LOGIN_RATE_LIMIT = {
  windowMs: 15 * 60 * 1000,
  // Failed attempts for one account from one client.
  maxPerAccountAndClient: 5,
  // Failed attempts from one client across all accounts. Higher, because an
  // office or household can share a single public address.
  maxPerClient: 30,
} as const;

// Counts the attempt in both counters, or in neither if one is exhausted.
// Returns 0 if the attempt is allowed, otherwise the wait time in milliseconds.
const RESERVE_SCRIPT = `
local wait = 0
for i, key in ipairs(KEYS) do
  if tonumber(redis.call('GET', key) or '0') >= tonumber(ARGV[i + 1]) then
    wait = math.max(wait, redis.call('PTTL', key))
  end
end
if wait > 0 then return wait end
for _, key in ipairs(KEYS) do
  if redis.call('INCR', key) == 1 then redis.call('PEXPIRE', key, ARGV[1]) end
end
return 0
`;

// Takes back a counted attempt. ARGV[1] = '1' also clears the account counter.
const RELEASE_SCRIPT = `
if ARGV[1] == '1' then redis.call('DEL', KEYS[1]) end
for _, key in ipairs(KEYS) do
  if tonumber(redis.call('GET', key) or '0') > 0 then redis.call('DECR', key) end
end
return 0
`;

export class TooManyLoginAttemptsException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message: 'Too many failed login attempts',
        error: 'Too Many Requests',
        retryAfterSeconds,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** A counted login attempt; `null` if Valkey was unavailable. */
export type LoginAttempt = { keys: [accountKey: string, clientKey: string] } | null;

@Injectable()
export class LoginRateLimiterService extends BaseService implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(logger: LoggingService, configService: ConfigService) {
    super(logger);
    this.redis = new Redis({
      host: configService.get<string>('ARCIVO_REDIS_HOST'),
      port: configService.get<number>('ARCIVO_REDIS_PORT'),
      // Fail fast, so an unavailable Valkey does not make logins hang.
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      commandTimeout: 1000,
    });
    this.redis.on('error', (error: Error) => {
      this.logger.warn(`Valkey connection error: ${error.message}`);
    });
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }

  /**
   * Counts the attempt before the password is checked, so that parallel
   * requests cannot exceed the limit.
   */
  async reserve(email: string, clientIp: string): Promise<LoginAttempt> {
    const client = clientNetwork(clientIp);
    const keys: [string, string] = [
      `login-rate-limit:account:${digest(`${email.trim().toLowerCase()}|${client}`)}`,
      `login-rate-limit:client:${digest(client)}`,
    ];

    let waitMs: number;
    try {
      waitMs = Number(
        await this.redis.eval(
          RESERVE_SCRIPT,
          keys.length,
          ...keys,
          LOGIN_RATE_LIMIT.windowMs,
          LOGIN_RATE_LIMIT.maxPerAccountAndClient,
          LOGIN_RATE_LIMIT.maxPerClient,
        ),
      );
    } catch (error) {
      // Prefer working logins over the limit while Valkey is down.
      this.logger.error(`Login rate limit is not applied: ${(error as Error).message}`);
      return null;
    }

    if (waitMs > 0) {
      this.logger.warn(`Login rate limit reached for client ${client}`);
      throw new TooManyLoginAttemptsException(Math.ceil(waitMs / 1000));
    }
    return { keys };
  }

  /** The login succeeded: do not count it and forget earlier typos. */
  async succeed(attempt: LoginAttempt): Promise<void> {
    await this.release(attempt, true);
  }

  /** The login failed for a reason other than wrong credentials. */
  async cancel(attempt: LoginAttempt): Promise<void> {
    await this.release(attempt, false);
  }

  private async release(attempt: LoginAttempt, clearAccount: boolean): Promise<void> {
    if (!attempt) return;
    try {
      await this.redis.eval(
        RELEASE_SCRIPT,
        attempt.keys.length,
        ...attempt.keys,
        clearAccount ? '1' : '0',
      );
    } catch (error) {
      this.logger.error(`Could not update the login rate limit: ${(error as Error).message}`);
    }
  }
}

/**
 * IPv6 clients usually control a whole /64 network, so they are counted by
 * network. IPv4 addresses are used as they are.
 */
export function clientNetwork(ip: string): string {
  const mappedIpv4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (mappedIpv4) return mappedIpv4;

  const address = ip.split('%')[0];
  if (!isIPv6(address)) return address;

  const [head, tail] = address.split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const tailGroups = tail ? tail.split(':') : [];
    while (groups.length + tailGroups.length < 8) groups.push('0');
    groups.push(...tailGroups);
  }
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}

/** Keeps email and IP addresses out of Valkey. */
function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
