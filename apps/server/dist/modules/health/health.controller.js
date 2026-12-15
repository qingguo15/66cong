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
Object.defineProperty(exports, "__esModule", { value: true });
exports.HealthController = void 0;
const common_1 = require("@nestjs/common");
const auth_decorators_1 = require("../../common/auth.decorators");
const persistence_service_1 = require("../../infra/persistence/persistence.service");
const snapshot_service_1 = require("../../infra/snapshot.service");
const VERSION = process.env.APP_VERSION ?? '0.1.0';
let HealthController = class HealthController {
    constructor(persistence, snapshots) {
        this.persistence = persistence;
        this.snapshots = snapshots;
    }
    health() {
        return { status: 'ok', uptimeSec: Math.round(process.uptime()) };
    }
    /** 就绪探针如实反映降级：内存实现返回 degraded，K8s 只摘流量不重启。 */
    ready() {
        const driver = this.persistence.driver;
        const snapshots = this.snapshots.driver;
        return {
            status: driver === 'postgres' && snapshots === 'redis' ? 'ok' : 'degraded',
            persistence: driver,
            snapshots,
            version: VERSION,
        };
    }
    version() {
        return { version: VERSION, commit: process.env.GIT_COMMIT ?? 'dev' };
    }
};
exports.HealthController = HealthController;
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Get)('healthz'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Object)
], HealthController.prototype, "health", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Get)('readyz'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Object)
], HealthController.prototype, "ready", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Get)('version'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Object)
], HealthController.prototype, "version", null);
exports.HealthController = HealthController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [persistence_service_1.PersistenceService,
        snapshot_service_1.SnapshotService])
], HealthController);
//# sourceMappingURL=health.controller.js.map