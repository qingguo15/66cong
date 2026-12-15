"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const platform_fastify_1 = require("@nestjs/platform-fastify");
const app_module_1 = require("./app.module");
const config_1 = require("./common/config");
async function bootstrap() {
    // 启动即校验环境变量：缺项直接退出（fail fast）
    const config = (0, config_1.loadConfig)();
    const app = await core_1.NestFactory.create(app_module_1.AppModule, new platform_fastify_1.FastifyAdapter({ trustProxy: true, bodyLimit: 256 * 1024 }), { bufferLogs: false });
    // 前端对无参 POST 常带 Content-Type 但无 body：在进入 body parser 前摘掉该头，
    // 避免 Fastify 抛「Body cannot be empty」。Nest 会在 listen 时注册自己的 JSON parser，
    // 因此这里不能覆盖 parser，只能用 onRequest 钩子。
    const fastify = app.getHttpAdapter().getInstance();
    fastify.addHook('onRequest', (request, _reply, done) => {
        const method = request.method.toUpperCase();
        const contentLength = request.headers['content-length'];
        const contentType = String(request.headers['content-type'] ?? '');
        if ((method === 'POST' || method === 'PUT' || method === 'PATCH') &&
            (contentLength === undefined || contentLength === '0' || contentLength === '') &&
            contentType.includes('application/json')) {
            delete request.headers['content-type'];
        }
        done();
    });
    app.setGlobalPrefix('api/v1', { exclude: ['healthz', 'readyz', 'version'] });
    app.enableCors({
        origin: config.CORS_ORIGIN === '*' ? true : config.CORS_ORIGIN.split(',').map((s) => s.trim()),
        credentials: false,
    });
    app.enableShutdownHooks();
    await app.listen({ port: config.PORT, host: config.HOST });
    const logger = new common_1.Logger('Bootstrap');
    logger.log(`6chong api listening on http://${config.HOST}:${config.PORT}/api/v1`);
    logger.log(`ws namespace: /ws/game · persistence=${config.persistence} · snapshots=${config.snapshots}`);
}
void bootstrap();
//# sourceMappingURL=main.js.map