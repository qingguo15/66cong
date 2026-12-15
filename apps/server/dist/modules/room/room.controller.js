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
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoomController = void 0;
const common_1 = require("@nestjs/common");
const protocol_1 = require("@6chong/protocol");
const auth_decorators_1 = require("../../common/auth.decorators");
const room_manager_1 = require("../game/room-manager");
let RoomController = class RoomController {
    constructor(manager) {
        this.manager = manager;
    }
    async create(user, body) {
        const input = protocol_1.createRoomSchema.parse(body ?? {});
        const actor = await this.manager.createRoom(user, input);
        return actor.toRoomDto();
    }
    byCode(code) {
        return this.manager.getActor(code).toRoomDto();
    }
    detail(idOrCode) {
        return this.manager.getActor(idOrCode).toRoomDto();
    }
    async join(user, idOrCode, body) {
        const input = protocol_1.joinRoomSchema.parse(body ?? {});
        const actor = await this.manager.join(idOrCode, user, input.seatNo);
        return actor.toRoomDto();
    }
    async leave(user, idOrCode) {
        await this.manager.leave(idOrCode, user);
    }
    async sit(user, idOrCode, seatNo) {
        const { seatNo: parsed } = protocol_1.sitSchema.parse({ seatNo: Number(seatNo) });
        const actor = await this.manager.sit(idOrCode, user, parsed);
        return actor.toRoomDto();
    }
    async stand(user, idOrCode, _seatNo) {
        await this.manager.stand(idOrCode, user);
    }
    async aiSeat(user, idOrCode, seatNo, body) {
        const input = protocol_1.aiSeatSchema.parse(body ?? {});
        const actor = await this.manager.fillAi(idOrCode, user, Number(seatNo), input.action, input.aiProfileId);
        return actor.toRoomDto();
    }
    async ready(user, idOrCode, body) {
        const input = protocol_1.readySchema.parse(body ?? {});
        await this.manager.getActor(idOrCode).ready(user, input.ready);
    }
    async start(user, idOrCode) {
        const actor = this.manager.getActor(idOrCode);
        await actor.start(user);
        return actor.toRoomDto();
    }
    async settings(user, idOrCode, body) {
        const input = protocol_1.updateRoomSettingsSchema.parse(body ?? {});
        const actor = this.manager.getActor(idOrCode);
        await actor.updateSettings(user, input);
        return actor.toRoomDto();
    }
    async dissolve(user, idOrCode) {
        await this.manager.getActor(idOrCode).dissolve(user);
    }
};
exports.RoomController = RoomController;
__decorate([
    (0, common_1.Post)(),
    (0, common_1.HttpCode)(201),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], RoomController.prototype, "create", null);
__decorate([
    (0, common_1.Get)('by-code/:code'),
    __param(0, (0, common_1.Param)('code')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Object)
], RoomController.prototype, "byCode", null);
__decorate([
    (0, common_1.Get)(':idOrCode'),
    __param(0, (0, common_1.Param)('idOrCode')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Object)
], RoomController.prototype, "detail", null);
__decorate([
    (0, common_1.Post)(':idOrCode/join'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('idOrCode')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], RoomController.prototype, "join", null);
__decorate([
    (0, common_1.Post)(':idOrCode/leave'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('idOrCode')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], RoomController.prototype, "leave", null);
__decorate([
    (0, common_1.Post)(':idOrCode/seats/:seatNo/sit'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('idOrCode')),
    __param(2, (0, common_1.Param)('seatNo')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], RoomController.prototype, "sit", null);
__decorate([
    (0, common_1.Post)(':idOrCode/seats/:seatNo/stand'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('idOrCode')),
    __param(2, (0, common_1.Param)('seatNo')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], RoomController.prototype, "stand", null);
__decorate([
    (0, common_1.Post)(':idOrCode/seats/:seatNo/ai'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('idOrCode')),
    __param(2, (0, common_1.Param)('seatNo')),
    __param(3, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, Object]),
    __metadata("design:returntype", Promise)
], RoomController.prototype, "aiSeat", null);
__decorate([
    (0, common_1.Post)(':idOrCode/ready'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('idOrCode')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], RoomController.prototype, "ready", null);
__decorate([
    (0, common_1.Post)(':idOrCode/start'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('idOrCode')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], RoomController.prototype, "start", null);
__decorate([
    (0, common_1.Patch)(':idOrCode/settings'),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('idOrCode')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], RoomController.prototype, "settings", null);
__decorate([
    (0, common_1.Post)(':idOrCode/dissolve'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('idOrCode')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], RoomController.prototype, "dissolve", null);
exports.RoomController = RoomController = __decorate([
    (0, common_1.Controller)('rooms'),
    __metadata("design:paramtypes", [room_manager_1.RoomManager])
], RoomController);
//# sourceMappingURL=room.controller.js.map