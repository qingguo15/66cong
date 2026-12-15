"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.encodeCursor = encodeCursor;
exports.decodeCursor = decodeCursor;
exports.compareDesc = compareDesc;
exports.isAfterCursor = isAfterCursor;
function encodeCursor(t, i) {
    return Buffer.from(JSON.stringify({ t, i }), 'utf8').toString('base64');
}
function decodeCursor(raw) {
    if (!raw)
        return null;
    try {
        const parsed = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
        if (typeof parsed.t === 'string' && typeof parsed.i === 'string')
            return parsed;
        return null;
    }
    catch {
        return null;
    }
}
function compareDesc(a, b) {
    if (a.t === b.t)
        return a.i < b.i ? 1 : a.i > b.i ? -1 : 0;
    return a.t < b.t ? 1 : -1;
}
function isAfterCursor(item, cursor) {
    if (!cursor)
        return true;
    return compareDesc(item, cursor) > 0;
}
//# sourceMappingURL=pagination.js.map