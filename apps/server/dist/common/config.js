"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.APP_CONFIG = void 0;
exports.loadConfig = loadConfig;
const zod_1 = require("zod");
/**
 * 环境变量校验：启动时 fail fast（03 文档 §4）。
 * 生产环境缺密钥直接退出，不用默认值静默上线。
 */
const envSchema = zod_1.z.object({
    NODE_ENV: zod_1.z.enum(['development', 'test', 'production']).default('development'),
    PORT: zod_1.z.coerce.number().int().min(1).max(65535).default(3000),
    HOST: zod_1.z.string().default('0.0.0.0'),
    CORS_ORIGIN: zod_1.z.string().default('*'),
    DATABASE_URL: zod_1.z.string().optional(),
    REDIS_URL: zod_1.z.string().optional(),
    JWT_ACCESS_SECRET: zod_1.z.string().min(16).optional(),
    JWT_REFRESH_SECRET: zod_1.z.string().min(16).optional(),
    JWT_ACCESS_TTL_SEC: zod_1.z.coerce.number().int().default(900),
    JWT_REFRESH_TTL_SEC: zod_1.z.coerce.number().int().default(2_592_000),
    TURN_TIMEOUT_MS: zod_1.z.coerce.number().int().default(25_000),
    TRUSTEE_AFTER_MS: zod_1.z.coerce.number().int().default(20_000),
    ROUND_INTERVAL_MS: zod_1.z.coerce.number().int().default(4000),
    FEATURE_VOICE_CHAT: zod_1.z.coerce.boolean().default(false),
    ASR_PROVIDER: zod_1.z.string().default('mock'),
    ASR_APP_KEY: zod_1.z.string().optional(),
    ASR_APP_SECRET: zod_1.z.string().optional(),
    CDN_BASE_URL: zod_1.z.string().default(''),
    LOG_LEVEL: zod_1.z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});
exports.APP_CONFIG = 'APP_CONFIG';
function loadConfig(env = process.env) {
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
//# sourceMappingURL=config.js.map