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
exports.MatchController = void 0;
const common_1 = require("@nestjs/common");
const protocol_1 = require("@6chong/protocol");
const auth_decorators_1 = require("../../common/auth.decorators");
const match_service_1 = require("./match.service");
let MatchController = class MatchController {
    constructor(matches) {
        this.matches = matches;
    }
    detail(matchId) {
        return this.matches.summary(matchId);
    }
    rounds(matchId, query) {
        const { limit, cursor } = protocol_1.paginationSchema.parse(query ?? {});
        return this.matches.rounds(matchId, limit, cursor ?? null);
    }
    scores(matchId) {
        return this.matches.scores(matchId);
    }
    replay(matchId) {
        return this.matches.replay(matchId);
    }
    myMatches(user, query) {
        const { limit, cursor } = protocol_1.paginationSchema.parse(query ?? {});
        return this.matches.myMatches(user.userId, limit, cursor ?? null);
    }
};
exports.MatchController = MatchController;
__decorate([
    (0, common_1.Get)('matches/:matchId'),
    __param(0, (0, common_1.Param)('matchId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], MatchController.prototype, "detail", null);
__decorate([
    (0, common_1.Get)('matches/:matchId/rounds'),
    __param(0, (0, common_1.Param)('matchId')),
    __param(1, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], MatchController.prototype, "rounds", null);
__decorate([
    (0, common_1.Get)('matches/:matchId/scores'),
    __param(0, (0, common_1.Param)('matchId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], MatchController.prototype, "scores", null);
__decorate([
    (0, common_1.Get)('matches/:matchId/replay'),
    __param(0, (0, common_1.Param)('matchId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], MatchController.prototype, "replay", null);
__decorate([
    (0, common_1.Get)('users/me/matches'),
    __param(0, (0, auth_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], MatchController.prototype, "myMatches", null);
exports.MatchController = MatchController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [match_service_1.MatchService])
], MatchController);
//# sourceMappingURL=match.controller.js.map