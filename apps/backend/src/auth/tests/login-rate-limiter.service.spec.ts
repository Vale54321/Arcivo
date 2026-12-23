import { ConfigService } from '@nestjs/config';
import { LoggingService } from 'logging/logging.service';
import {
  clientNetwork,
  LOGIN_RATE_LIMIT,
  LoginRateLimiterService,
  TooManyLoginAttemptsException,
} from '../login-rate-limiter.service';

const logger = {
  setContext: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
} as unknown as LoggingService;

function createService(host: string, port: number): LoginRateLimiterService {
  const config = { ARCIVO_REDIS_HOST: host, ARCIVO_REDIS_PORT: port };
  return new LoginRateLimiterService(logger, {
    get: (key: keyof typeof config) => config[key],
  } as unknown as ConfigService);
}

describe(clientNetwork.name, () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0DB8:1:2::99', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['fe80::1%eth0', 'fe80:0:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
  ])('maps %s to %s', (ip, expected) => {
    expect(clientNetwork(ip)).toBe(expected);
  });
});

describe(LoginRateLimiterService.name, () => {
  it('allows logins while Valkey is unavailable', async () => {
    const service = createService('127.0.0.1', 1);
    try {
      const attempt = await service.reserve('ada@example.com', '203.0.113.7');
      expect(attempt).toBeNull();
      await expect(service.succeed(attempt)).resolves.toBeUndefined();
    } finally {
      service.onModuleDestroy();
    }
  });
});

// Needs a disposable Valkey, for example:
// docker run --rm -p 6390:6379 valkey/valkey:9
// TEST_REDIS_PORT=6390 npx jest login-rate-limiter
const testPort = Number(process.env.TEST_REDIS_PORT);
// Skipped tests look like passed ones in CI, so a missing Valkey is an error there.
if (process.env.CI && !testPort) throw new Error('TEST_REDIS_PORT must be set in CI');
(testPort ? describe : describe.skip)(`${LoginRateLimiterService.name} with Valkey`, () => {
  const { maxPerAccountAndClient, maxPerClient, windowMs } = LOGIN_RATE_LIMIT;
  const ip = '203.0.113.7';
  let service: LoginRateLimiterService;

  beforeEach(async () => {
    service = createService('127.0.0.1', testPort);
    await new Promise((resolve) => service['redis'].once('ready', resolve));
    await service['redis'].flushdb();
  });

  afterEach(() => service.onModuleDestroy());

  async function fail(times: number, email = 'ada@example.com', clientIp = ip): Promise<void> {
    for (let i = 0; i < times; i++) await service.reserve(email, clientIp);
  }

  it('blocks an account for one client after too many failures', async () => {
    await fail(maxPerAccountAndClient);

    const error = await service.reserve('ADA@example.com', ip).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(TooManyLoginAttemptsException);
    const { retryAfterSeconds } = error as TooManyLoginAttemptsException;
    expect(retryAfterSeconds).toBeGreaterThan(windowMs / 1000 - 10);
    expect(retryAfterSeconds).toBeLessThanOrEqual(windowMs / 1000);

    await expect(service.reserve('ada@example.com', '198.51.100.1')).resolves.not.toBeNull();
    await expect(service.reserve('bob@example.com', ip)).resolves.not.toBeNull();
  });

  it('blocks a client that tries many accounts', async () => {
    for (let i = 0; i < maxPerClient; i++) await fail(1, `user${i}@example.com`);

    await expect(service.reserve('new@example.com', ip)).rejects.toThrow(
      TooManyLoginAttemptsException,
    );
  });

  it('does not let parallel requests exceed the limit', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => service.reserve('ada@example.com', ip)),
    );
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      maxPerAccountAndClient,
    );
  });

  it('resets the account but not the client counter after a successful login', async () => {
    await fail(maxPerAccountAndClient - 1);
    await service.succeed(await service.reserve('ada@example.com', ip));
    await fail(maxPerAccountAndClient);
    await expect(service.reserve('ada@example.com', ip)).rejects.toThrow();

    // 4 + 5 failures are counted for the client, the successful login is not.
    const remaining = maxPerClient - (2 * maxPerAccountAndClient - 1);
    for (let i = 0; i < remaining; i++) await fail(1, `user${i}@example.com`);
    await expect(service.reserve('new@example.com', ip)).rejects.toThrow();
  });

  it('does not count cancelled attempts', async () => {
    for (let i = 0; i < maxPerClient + 1; i++) {
      await service.cancel(await service.reserve('ada@example.com', ip));
    }
    await expect(service.reserve('ada@example.com', ip)).resolves.not.toBeNull();
  });

  it('never extends the window', async () => {
    await fail(1);
    const [key] = await service['redis'].keys('login-rate-limit:account:*');
    await service['redis'].pexpire(key, 5000);
    await fail(1);
    expect(await service['redis'].pttl(key)).toBeLessThanOrEqual(5000);
  });
});
