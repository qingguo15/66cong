"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ok = ok;
exports.err = err;
exports.unwrap = unwrap;
function ok(value) {
    return { ok: true, value };
}
function err(error) {
    return { ok: false, error };
}
function unwrap(result) {
    if (!result.ok)
        throw new Error(String(result.error));
    return result.value;
}
//# sourceMappingURL=result.js.map