import { z } from 'zod';
/**
 * WS 协议（02 文档 §5）：点分消息名，v1 内只增不改。
 * 信封：{ v, t, id?, seq?, ts, d }
 */
export declare const wsEnvelopeSchema: z.ZodObject<{
    v: z.ZodDefault<z.ZodNumber>;
    t: z.ZodString;
    id: z.ZodOptional<z.ZodString>;
    seq: z.ZodOptional<z.ZodNumber>;
    ts: z.ZodOptional<z.ZodNumber>;
    d: z.ZodUnknown;
}, "strip", z.ZodTypeAny, {
    v: number;
    t: string;
    id?: string | undefined;
    seq?: number | undefined;
    ts?: number | undefined;
    d?: unknown;
}, {
    t: string;
    v?: number | undefined;
    id?: string | undefined;
    seq?: number | undefined;
    ts?: number | undefined;
    d?: unknown;
}>;
export type WsEnvelope<T = unknown> = {
    v: number;
    t: string;
    id?: string;
    seq?: number;
    ts: number;
    d: T;
};
export declare const clientCommands: {
    readonly 'room.join': z.ZodObject<{
        roomId: z.ZodString;
        lastSeq: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        roomId: string;
        lastSeq?: number | undefined;
    }, {
        roomId: string;
        lastSeq?: number | undefined;
    }>;
    readonly 'room.leave': z.ZodDefault<z.ZodObject<{}, "strip", z.ZodTypeAny, {}, {}>>;
    readonly 'seat.sit': z.ZodObject<{
        seatNo: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        seatNo: number;
    }, {
        seatNo: number;
    }>;
    readonly 'seat.stand': z.ZodDefault<z.ZodObject<{}, "strip", z.ZodTypeAny, {}, {}>>;
    readonly 'seat.resume': z.ZodDefault<z.ZodObject<{}, "strip", z.ZodTypeAny, {}, {}>>;
    readonly 'player.ready': z.ZodObject<{
        ready: z.ZodBoolean;
    }, "strip", z.ZodTypeAny, {
        ready: boolean;
    }, {
        ready: boolean;
    }>;
    readonly 'game.start': z.ZodDefault<z.ZodObject<{}, "strip", z.ZodTypeAny, {}, {}>>;
    readonly 'game.play': z.ZodObject<{
        cards: z.ZodArray<z.ZodNumber, "many">;
        cmdId: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        cards: number[];
        cmdId: string;
    }, {
        cards: number[];
        cmdId: string;
    }>;
    readonly 'game.pass': z.ZodObject<{
        cmdId: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        cmdId: string;
    }, {
        cmdId: string;
    }>;
    readonly 'game.hint': z.ZodDefault<z.ZodObject<{}, "strip", z.ZodTypeAny, {}, {}>>;
    readonly 'voice.start': z.ZodObject<{
        mode: z.ZodDefault<z.ZodEnum<["ptt", "vad"]>>;
    }, "strip", z.ZodTypeAny, {
        mode: "ptt" | "vad";
    }, {
        mode?: "ptt" | "vad" | undefined;
    }>;
    readonly 'voice.text': z.ZodObject<{
        text: z.ZodString;
        confidence: z.ZodDefault<z.ZodNumber>;
        sessionId: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        text: string;
        confidence: number;
        sessionId?: string | undefined;
    }, {
        text: string;
        confidence?: number | undefined;
        sessionId?: string | undefined;
    }>;
    readonly 'voice.intent': z.ZodObject<{
        type: z.ZodString;
        payload: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        confidence: z.ZodDefault<z.ZodNumber>;
        cmdId: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: string;
        confidence: number;
        payload: Record<string, unknown>;
        cmdId?: string | undefined;
    }, {
        type: string;
        confidence?: number | undefined;
        payload?: Record<string, unknown> | undefined;
        cmdId?: string | undefined;
    }>;
    readonly 'voice.stop': z.ZodObject<{
        sessionId: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        sessionId?: string | undefined;
    }, {
        sessionId?: string | undefined;
    }>;
    readonly 'chat.text': z.ZodObject<{
        text: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        text: string;
    }, {
        text: string;
    }>;
    readonly 'room.settings.update': z.ZodObject<{
        bgmPresetId: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        bgmPresetId?: string | undefined;
    }, {
        bgmPresetId?: string | undefined;
    }>;
    readonly ping: z.ZodDefault<z.ZodObject<{}, "strip", z.ZodTypeAny, {}, {}>>;
};
export type ClientCommandType = keyof typeof clientCommands;
export type ClientCommandPayload<T extends ClientCommandType> = z.infer<(typeof clientCommands)[T]>;
export declare const CLIENT_COMMAND_TYPES: ClientCommandType[];
export type ComboDto = {
    rank: string;
    count: number;
};
export type SeatViewDto = {
    seatNo: number;
    team: number;
    occupantType: 'human' | 'ai' | 'empty';
    userId: string | null;
    nickname: string | null;
    avatarUrl: string | null;
    ready: boolean;
    online: boolean;
    trustee: boolean;
    isOwner: boolean;
    isBench: boolean;
    totalPoints: number;
    handCount: number | null;
    aiLevel: string | null;
};
export type SnapshotDto = {
    room: {
        id: string;
        code: string;
        status: string;
        mode: 'solo' | 'multi';
        ruleSetId: string;
        ruleVersion: string;
        bgmPresetId: string | null;
        plannedRounds: number;
        playerCount: number;
        baseScore: number;
        allowVoice: boolean;
        ownerId: string;
    };
    seats: SeatViewDto[];
    match: {
        id: string;
        roundNo: number;
        status: string;
        plannedRounds: number;
    } | null;
    round: {
        roundNo: number;
        phase: 'DEALING' | 'PLAYING' | 'SETTLED';
        turnSeat: number | null;
        deadlineAt: number | null;
        leadCombo: ComboDto | null;
        leadSeat: number | null;
        passedSeats: number[];
        finishOrder: number[];
        seedCommit: string | null;
        markedCard: {
            cardId: number;
            seat: number;
        } | null;
    } | null;
    scores: Array<{
        seatNo: number;
        team: number;
        totalPoints: number;
    }>;
    rounds: Array<{
        roundNo: number;
        finishOrder: number[];
        results: Array<{
            seatNo: number;
            team: number;
            finishRank: number | null;
            isDazhong: boolean;
            isCaught: boolean;
            deltaPoints: number;
            reasons: string[];
        }>;
    }>;
    self: {
        seatNo: number | null;
        hand: number[];
    } | null;
    watcher: boolean;
    seq: number;
};
export type ServerEventPayloads = {
    /** null = 需要 Gateway 按连接生成裁剪后的快照 */
    'room.snapshot': SnapshotDto | null;
    'room.patch': {
        events: WsEnvelope[];
        seq: number;
    };
    'room.seat.updated': {
        seatNo: number;
        occupantType: string;
        userId: string | null;
        nickname: string | null;
        ready: boolean;
        online: boolean;
        trustee: boolean;
        isOwner: boolean;
        totalPoints: number;
    };
    'room.closed': {
        reason: string;
    };
    'room.started': {
        matchId: string;
        roundNo: number;
        dealerSeat: number;
    };
    'game.round.started': {
        roundNo: number;
        leadSeat: number;
        dealerSeat: number;
        seedCommit: string;
        markedCard: {
            cardId: number;
            seat: number;
        } | null;
    };
    'game.dealt': {
        hand: number[];
        handCounts: number[];
        roundNo: number;
        markedCard: {
            cardId: number;
            seat: number;
        } | null;
    };
    'game.turn': {
        seatNo: number;
        deadlineAt: number;
        leadCombo: ComboDto | null;
    };
    'game.played': {
        seatNo: number;
        combo: ComboDto;
        remaining: number;
        cards?: number[];
    };
    'game.passed': {
        seatNo: number;
        trickReset?: boolean;
        jiefeng?: boolean;
        nextLeadSeat?: number | null;
    };
    'game.timeout': {
        seatNo: number;
        autoAction: 'pass' | 'play';
    };
    'game.hint': {
        combos: Array<{
            rank: string;
            count: number;
            cards: number[];
        }>;
    };
    'game.round.ended': {
        roundNo: number;
        finishOrder: number[];
        results: Array<{
            seatNo: number;
            team: number;
            finishRank: number | null;
            isDazhong: boolean;
            isCaught: boolean;
            deltaPoints: number;
            reasons: string[];
        }>;
        seedReveal: string;
        dao?: number;
        pattern?: string;
        patternName?: string;
    };
    'game.match.ended': {
        winnerTeam: number | null;
        scores: Array<{
            seatNo: number;
            team: number;
            totalPoints: number;
        }>;
    };
    'score.updated': {
        scores: Array<{
            seatNo: number;
            team: number;
            totalPoints: number;
        }>;
    };
    'voice.asr.partial': {
        sessionId: string;
        text: string;
    };
    'voice.asr.final': {
        sessionId: string;
        text: string;
        confidence: number;
    };
    'voice.intent': {
        type: string;
        payload: Record<string, unknown>;
        confidence: number;
        requiresConfirm: boolean;
    };
    'ai.said': {
        seatNo: number;
        text: string;
        audioUrl?: string;
    };
    'chat.message': {
        seatNo: number | null;
        userId: string;
        text: string;
        voice: boolean;
    };
    'bgm.changed': {
        presetId: string;
        tracks: unknown[];
    };
    'auth.kicked': {
        reason: string;
    };
    error: {
        code: string;
        message: string;
        cmdId?: string;
        details?: Record<string, unknown>;
    };
};
export type ServerEventType = keyof ServerEventPayloads;
export declare function buildServerEvent<T extends ServerEventType>(t: T, d: ServerEventPayloads[T], seq?: number): WsEnvelope<ServerEventPayloads[T]>;
//# sourceMappingURL=ws.d.ts.map