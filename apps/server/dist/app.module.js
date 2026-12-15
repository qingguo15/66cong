"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const config_module_1 = require("./common/config.module");
const auth_guard_1 = require("./common/auth.guard");
const http_exception_filter_1 = require("./common/http-exception.filter");
const infra_module_1 = require("./infra/infra.module");
const auth_module_1 = require("./modules/auth/auth.module");
const game_module_1 = require("./modules/game/game.module");
const health_module_1 = require("./modules/health/health.module");
const match_module_1 = require("./modules/match/match.module");
const media_module_1 = require("./modules/media/media.module");
const voice_module_1 = require("./modules/voice/voice.module");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [
            config_module_1.AppConfigModule,
            infra_module_1.InfraModule,
            auth_module_1.AuthModule,
            game_module_1.GameModule,
            match_module_1.MatchModule,
            voice_module_1.VoiceModule,
            media_module_1.MediaModule,
            health_module_1.HealthModule,
        ],
        providers: [
            { provide: core_1.APP_GUARD, useClass: auth_guard_1.AuthGuard },
            { provide: core_1.APP_FILTER, useClass: http_exception_filter_1.AllExceptionsFilter },
        ],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map