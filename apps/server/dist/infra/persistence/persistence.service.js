"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var PersistenceService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PersistenceService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("../../common/config");
const memory_1 = require("./memory");
const postgres_1 = require("./postgres");
let PersistenceService = PersistenceService_1 = class PersistenceService {
    constructor(config) {
        this.config = config;
        this.logger = new common_1.Logger(PersistenceService_1.name);
        this.port =
            config.persistence === 'postgres' && config.DATABASE_URL
                ? new postgres_1.PostgresPersistence(config.DATABASE_URL)
                : new memory_1.MemoryPersistence();
    }
    get driver() {
        return this.port.driver;
    }
    async onModuleInit() {
        try {
            await this.port.init();
            this.logger.log(`persistence driver=${this.port.driver}`);
        }
        catch (error) {
            if (this.config.isProduction)
                throw error;
            // 本地没有 PG 时降级为内存，保证 `pnpm dev` 一键可跑；/readyz 会如实反映。
            this.logger.warn(`PostgreSQL 不可用，降级内存存储: ${String(error)}`);
            this.port = new memory_1.MemoryPersistence();
        }
    }
    async onModuleDestroy() {
        await this.port.close();
    }
};
exports.PersistenceService = PersistenceService;
exports.PersistenceService = PersistenceService = PersistenceService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(config_1.APP_CONFIG)),
    __metadata("design:paramtypes", [Object])
], PersistenceService);
//# sourceMappingURL=persistence.service.js.map