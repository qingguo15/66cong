import { z } from 'zod';

/**
 * 环境变量校验：启动时 fail fast（03 文档 §4）。
 * 生产环境缺密钥直接退出，不用默认值静默上线。
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('0.0.0.0'),
  CORS_ORIGIN: z.string().default('*'),
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
  JWT_ACCESS_TTL_SEC: z.coerce.number().int().default(900),
  JWT_REFRESH_TTL_SEC: z.coerce.number().int().default(2_592_000),
  TURN_TIMEOUT_MS: z.coerce.number().int().default(25_000),
  TRUSTEE_AFTER_MS: z.coerce.number().int().default(20_000),
  /** 房主离线超过该时长自动移交给最早入座的真人（PRD F2-4：60s） */
  OWNER_TRANSFER_MS: z.coerce.number().int().default(60_000),
  ROUND_INTERVAL_MS: z.coerce.number().int().default(4000),
  FEATURE_VOICE_CHAT: z.coerce.boolean().default(false),
  ASR_PROVIDER: z.string().default('mock'),
  ASR_APP_KEY: z.string().optional(),
  ASR_APP_SECRET: z.string().optional(),
  CDN_BASE_URL: z.string().default(''),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export type AppConfig = z.infer<typeof envSchema> & {
  accessSecret: string;
  refreshSecret: string;
  persistence: 'memory' | 'postgres';
  snapshots: 'memory' | 'redis';
  isProduction: boolean;
};

export const APP_CONFIG = 'APP_CONFIG';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`环境变量校验失败: ${detail}`);
  }
  const value = parsed.data;
  const isProduction = value.NODE_ENV === 'production';
  if (isProduction && (!value.JWT_ACCESS_SECRET || !value.JWT_REFRESH_SECRET)) {
    throw new Error('生产环境必须配置 JWT_ACCESS_SECRET 与 JWT_REFRESH_SECRET');
  }
  return {
    ...value,
    accessSecret: value.JWT_ACCESS_SECRET ?? 'dev-access-secret-do-not-use-in-prod',
    refreshSecret: value.JWT_REFRESH_SECRET ?? 'dev-refresh-secret-do-not-use-in-prod',
    persistence: value.DATABASE_URL ? 'postgres' : 'memory',
    snapshots: value.REDIS_URL ? 'redis' : 'memory',
    isProduction,
  };
}
