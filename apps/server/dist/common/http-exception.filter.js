"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AllExceptionsFilter = void 0;
const common_1 = require("@nestjs/common");
const zod_1 = require("zod");
const shared_1 = require("@6chong/shared");
const errors_1 = require("./errors");
let AllExceptionsFilter = class AllExceptionsFilter {
    constructor() {
        this.logger = new common_1.Logger('Exception');
    }
    catch(exception, host) {
        const ctx = host.switchToHttp();
        const reply = ctx.getResponse();
        const traceId = (0, shared_1.createId)();
        let status = common_1.HttpStatus.INTERNAL_SERVER_ERROR;
        let code = 'INTERNAL';
        let message = '服务异常，请稍后重试';
        let details;
        if (exception instanceof errors_1.AppError) {
            status = exception.status;
            code = exception.code;
            message = exception.message;
            details = exception.details;
        }
        else if (exception instanceof zod_1.ZodError) {
            status = common_1.HttpStatus.BAD_REQUEST;
            code = 'VALIDATION_FAILED';
            message = '参数校验失败';
            details = { issues: exception.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) };
        }
        else if (exception instanceof common_1.HttpException) {
            status = exception.getStatus();
            const response = exception.getResponse();
            if (typeof response === 'string')
                message = response;
            else if (typeof response === 'object' && response !== null) {
                const body = response;
                message = Array.isArray(body.message) ? body.message.join('; ') : body.message ?? message;
            }
            code = status === 404 ? 'ROOM_NOT_FOUND' : status === 401 ? 'UNAUTHORIZED' : 'VALIDATION_FAILED';
        }
        if (status >= 500) {
            this.logger.error(`[${traceId}] ${exception instanceof Error ? exception.stack : String(exception)}`);
        }
        if (reply.sent)
            return;
        void reply.status(status).send({ error: { code, message, traceId, details } });
    }
};
exports.AllExceptionsFilter = AllExceptionsFilter;
exports.AllExceptionsFilter = AllExceptionsFilter = __decorate([
    (0, common_1.Catch)()
], AllExceptionsFilter);
//# sourceMappingURL=http-exception.filter.js.map