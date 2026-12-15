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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppLogger = void 0;
const common_1 = require("@nestjs/common");
const pino_1 = __importDefault(require("pino"));
const config_1 = require("../common/config");
/** 结构化日志（pino JSON），按 roomId/matchId/traceId 串联，便于 Loki 检索。 */
let AppLogger = class AppLogger {
    constructor(config) {
        this.root = (0, pino_1.default)({
            level: config.LOG_LEVEL,
            base: { service: '6chong-api', env: config.NODE_ENV },
            timestamp: pino_1.default.stdTimeFunctions.isoTime,
        });
    }
    child(bindings) {
        return this.root.child(bindings);
    }
    info(bindings, message) {
        this.root.info(bindings, message);
    }
    warn(bindings, message) {
        this.root.warn(bindings, message);
    }
    error(bindings, message) {
        this.root.error(bindings, message);
    }
};
exports.AppLogger = AppLogger;
exports.AppLogger = AppLogger = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(config_1.APP_CONFIG)),
    __metadata("design:paramtypes", [Object])
], AppLogger);
//# sourceMappingURL=logger.service.js.map