"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppError = void 0;
exports.fail = fail;
const protocol_1 = require("@6chong/protocol");
/** 业务错误：统一携带错误码，由全局过滤器转成 02 文档的错误响应体。 */
class AppError extends Error {
    constructor(code, message, details) {
        super(message);
        this.name = 'AppError';
        this.code = code;
        this.details = details;
    }
    get status() {
        return protocol_1.ERROR_STATUS[this.code] ?? 500;
    }
}
exports.AppError = AppError;
function fail(code, message, details) {
    throw new AppError(code, message, details);
}
//# sourceMappingURL=errors.js.map