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
exports.UserService = void 0;
const common_1 = require("@nestjs/common");
const shared_1 = require("@6chong/shared");
const persistence_service_1 = require("../../infra/persistence/persistence.service");
const errors_1 = require("../../common/errors");
let UserService = class UserService {
    constructor(persistence) {
        this.persistence = persistence;
    }
    async findById(id) {
        return this.persistence.port.findUserById(id);
    }
    async requireById(id) {
        const user = await this.findById(id);
        if (!user)
            (0, errors_1.fail)('UNAUTHORIZED', '用户不存在');
        return user;
    }
    async findByDevice(deviceId) {
        return this.persistence.port.findUserByDeviceId(deviceId);
    }
    async findByPhone(phone) {
        return this.persistence.port.findUserByPhone(phone);
    }
    async ensureGuest(deviceId, nickname) {
        const existing = await this.findByDevice(deviceId);
        if (existing)
            return existing;
        return this.persistence.port.createUser({
            deviceId,
            nickname: nickname ?? `玩家${deviceId.slice(-4)}`,
            isGuest: true,
        });
    }
    async ensurePhoneUser(phone, nickname) {
        const existing = await this.findByPhone(phone);
        if (existing)
            return existing;
        return this.persistence.port.createUser({
            phone,
            nickname: nickname ?? `玩家${phone.slice(-4)}`,
            isGuest: false,
        });
    }
    async update(id, patch) {
        const updated = await this.persistence.port.updateUser(id, patch);
        if (!updated)
            throw new errors_1.AppError('UNAUTHORIZED', '用户不存在');
        return updated;
    }
    newId() {
        return (0, shared_1.createId)();
    }
};
exports.UserService = UserService;
exports.UserService = UserService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [persistence_service_1.PersistenceService])
], UserService);
//# sourceMappingURL=user.service.js.map