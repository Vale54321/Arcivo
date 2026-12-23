import * as Joi from 'joi';
import { resolve } from 'node:path';

export const configValidationSchema = Joi.object({
  PORT: Joi.number().default(3000),
  // Reverse proxies whose X-Forwarded-For header is trusted: the number of
  // proxies in front of the backend, or a comma-separated list of their
  // addresses or subnets. Without it, all clients behind a proxy share one
  // address and therefore one login rate limit.
  // Keep it at 0 if clients reach the backend directly. Otherwise they can forge
  // the header and bypass the login rate limit.
  TRUST_PROXY: Joi.alternatives()
    .try(Joi.number().integer().min(0), Joi.string().invalid('true'))
    .default(0),

  // Gotenberg configuration
  GOTENBERG_URL: Joi.string().uri().default('http://localhost:3001'),

  // Redis configuration
  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().default(6379),

  // Database configuration
  DB_HOST: Joi.string().default('localhost'),
  DB_PORT: Joi.number().default(5432),
  DB_USERNAME: Joi.string().default('arcivo'),
  DB_PASSWORD: Joi.string().required(),
  DB_DATABASE: Joi.string().default('arcivo'),

  // Authentication configuration
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_TOKEN_TTL: Joi.string()
    .pattern(/^\d+[smhd]$/)
    .default('15m'),
  // Local development only. When enabled, the frontend can request a token for
  // the seeded administrator without submitting credentials.
  DEV_AUTO_AUTH_DEFAULT_ADMIN: Joi.boolean().default(false),

  // Days until documents in the trash are deleted permanently. 0 disables the
  // automatic cleanup.
  TRASH_RETENTION_DAYS: Joi.number().integer().min(0).max(36500).default(30),

  // Keep uploaded files outside the application directory so app relocations
  // and rebuilds do not make existing documents unavailable.
  STORAGE_ROOT: Joi.string().default(resolve(__dirname, '../../../../data/library')),
});
