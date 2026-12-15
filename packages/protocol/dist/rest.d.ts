import { z } from 'zod';
/** REST 契约（02 文档 §4）。请求体用 zod 校验，响应类型供前后端共享。 */
export declare const seatNoSchema: z.ZodNumber;
export declare const roomModeSchema: z.ZodEnum<["solo", "multi"]>;
export declare const aiLevelSchema: z.ZodEnum<["novice", "skilled", "master"]>;
export declare const authGuestSchema: z.ZodObject<{
    deviceId: z.ZodString;
    nickname: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    deviceId: string;
    nickname?: string | undefined;
}, {
    deviceId: string;
    nickname?: string | undefined;
}>;
export type AuthGuestInput = z.infer<typeof authGuestSchema>;
export declare const authSmsCodeSchema: z.ZodObject<{
    phone: z.ZodString;
}, "strip", z.ZodTypeAny, {
    phone: string;
}, {
    phone: string;
}>;
export declare const authSmsLoginSchema: z.ZodObject<{
    phone: z.ZodString;
    code: z.ZodString;
    nickname: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    code: string;
    phone: string;
    nickname?: string | undefined;
}, {
    code: string;
    phone: string;
    nickname?: string | undefined;
}>;
export declare const refreshTokenSchema: z.ZodObject<{
    refreshToken: z.ZodString;
}, "strip", z.ZodTypeAny, {
    refreshToken: string;
}, {
    refreshToken: string;
}>;
export declare const updateUserSchema: z.ZodEffects<z.ZodObject<{
    nickname: z.ZodOptional<z.ZodString>;
    avatarUrl: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    nickname?: string | undefined;
    avatarUrl?: string | undefined;
}, {
    nickname?: string | undefined;
    avatarUrl?: string | undefined;
}>, {
    nickname?: string | undefined;
    avatarUrl?: string | undefined;
}, {
    nickname?: string | undefined;
    avatarUrl?: string | undefined;
}>;
export declare const seatPlanSchema: z.ZodObject<{
    seat: z.ZodNumber;
    type: z.ZodEnum<["human", "ai", "empty"]>;
    aiProfileId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "human" | "ai" | "empty";
    seat: number;
    aiProfileId?: string | undefined;
}, {
    type: "human" | "ai" | "empty";
    seat: number;
    aiProfileId?: string | undefined;
}>;
export declare const createRoomSchema: z.ZodObject<{
    mode: z.ZodDefault<z.ZodEnum<["solo", "multi"]>>;
    playerCount: z.ZodDefault<z.ZodNumber>;
    plannedRounds: z.ZodDefault<z.ZodNumber>;
    baseScore: z.ZodDefault<z.ZodNumber>;
    aiFill: z.ZodDefault<z.ZodBoolean>;
    allowVoice: z.ZodDefault<z.ZodBoolean>;
    aiLevel: z.ZodDefault<z.ZodEnum<["novice", "skilled", "master"]>>;
    bgmPresetId: z.ZodOptional<z.ZodString>;
    ruleSetId: z.ZodDefault<z.ZodString>;
    ruleVersion: z.ZodDefault<z.ZodString>;
    seats: z.ZodOptional<z.ZodArray<z.ZodObject<{
        seat: z.ZodNumber;
        type: z.ZodEnum<["human", "ai", "empty"]>;
        aiProfileId: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "human" | "ai" | "empty";
        seat: number;
        aiProfileId?: string | undefined;
    }, {
        type: "human" | "ai" | "empty";
        seat: number;
        aiProfileId?: string | undefined;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    mode: "solo" | "multi";
    playerCount: number;
    plannedRounds: number;
    baseScore: number;
    aiFill: boolean;
    allowVoice: boolean;
    aiLevel: "novice" | "skilled" | "master";
    ruleSetId: string;
    ruleVersion: string;
    bgmPresetId?: string | undefined;
    seats?: {
        type: "human" | "ai" | "empty";
        seat: number;
        aiProfileId?: string | undefined;
    }[] | undefined;
}, {
    mode?: "solo" | "multi" | undefined;
    playerCount?: number | undefined;
    plannedRounds?: number | undefined;
    baseScore?: number | undefined;
    aiFill?: boolean | undefined;
    allowVoice?: boolean | undefined;
    aiLevel?: "novice" | "skilled" | "master" | undefined;
    bgmPresetId?: string | undefined;
    ruleSetId?: string | undefined;
    ruleVersion?: string | undefined;
    seats?: {
        type: "human" | "ai" | "empty";
        seat: number;
        aiProfileId?: string | undefined;
    }[] | undefined;
}>;
export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export declare const joinRoomSchema: z.ZodObject<{
    seatNo: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    seatNo?: number | undefined;
}, {
    seatNo?: number | undefined;
}>;
export declare const sitSchema: z.ZodObject<{
    seatNo: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    seatNo: number;
}, {
    seatNo: number;
}>;
export declare const standSchema: z.ZodObject<{
    seatNo: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    seatNo?: number | undefined;
}, {
    seatNo?: number | undefined;
}>;
export declare const readySchema: z.ZodObject<{
    ready: z.ZodBoolean;
}, "strip", z.ZodTypeAny, {
    ready: boolean;
}, {
    ready: boolean;
}>;
export declare const aiSeatSchema: z.ZodObject<{
    action: z.ZodDefault<z.ZodEnum<["fill", "remove"]>>;
    aiProfileId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    action: "fill" | "remove";
    aiProfileId?: string | undefined;
}, {
    aiProfileId?: string | undefined;
    action?: "fill" | "remove" | undefined;
}>;
export declare const updateRoomSettingsSchema: z.ZodObject<{
    bgmPresetId: z.ZodOptional<z.ZodString>;
    allowVoice: z.ZodOptional<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    allowVoice?: boolean | undefined;
    bgmPresetId?: string | undefined;
}, {
    allowVoice?: boolean | undefined;
    bgmPresetId?: string | undefined;
}>;
export declare const paginationSchema: z.ZodObject<{
    cursor: z.ZodOptional<z.ZodString>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    cursor?: string | undefined;
}, {
    cursor?: string | undefined;
    limit?: number | undefined;
}>;
export declare const voiceUtteranceSchema: z.ZodObject<{
    text: z.ZodString;
    confidence: z.ZodDefault<z.ZodNumber>;
    roomId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    text: string;
    confidence: number;
    roomId?: string | undefined;
}, {
    text: string;
    confidence?: number | undefined;
    roomId?: string | undefined;
}>;
export declare const voiceIntentSchema: z.ZodObject<{
    type: z.ZodEnum<["PLAY_CARDS", "PASS", "HINT", "SORT", "READY", "START", "SIT", "CHANGE_BGM", "CHAT", "UNKNOWN"]>;
    payload: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    confidence: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    type: "PLAY_CARDS" | "PASS" | "HINT" | "SORT" | "READY" | "START" | "SIT" | "CHANGE_BGM" | "CHAT" | "UNKNOWN";
    confidence: number;
    payload: Record<string, unknown>;
}, {
    type: "PLAY_CARDS" | "PASS" | "HINT" | "SORT" | "READY" | "START" | "SIT" | "CHANGE_BGM" | "CHAT" | "UNKNOWN";
    confidence?: number | undefined;
    payload?: Record<string, unknown> | undefined;
}>;
export type UserDto = {
    id: string;
    nickname: string;
    avatarUrl: string | null;
    realnameStatus: number;
    isGuest: boolean;
};
export type SeatDto = {
    seatNo: number;
    team: number;
    occupantType: 'human' | 'ai' | 'empty';
    userId: string | null;
    aiProfileId: string | null;
    nickname: string | null;
    avatarUrl: string | null;
    ready: boolean;
    online: boolean;
    trustee: boolean;
    isOwner: boolean;
    totalPoints: number;
    handCount: number | null;
    aiLevel?: string | null;
    isBench: boolean;
};
export type RoomDto = {
    id: string;
    code: string;
    status: RoomStatus;
    ownerId: string;
    mode: 'solo' | 'multi';
    ruleSetId: string;
    ruleVersion: string;
    playerCount: number;
    plannedRounds: number;
    baseScore: number;
    bgmPresetId: string | null;
    allowVoice: boolean;
    aiFill: boolean;
    seats: SeatDto[];
    currentMatchId: string | null;
    roundNo: number;
    createdAt: string;
};
export declare const ROOM_STATUSES: readonly ["WAITING", "READY", "PLAYING", "SETTLING", "ROUND_END", "MATCH_END", "CLOSED"];
export type RoomStatus = (typeof ROOM_STATUSES)[number];
export type RoundResultDto = {
    seatNo: number;
    team: number;
    finishRank: number | null;
    isDazhong: boolean;
    isCaught: boolean;
    deltaPoints: number;
    reasons: string[];
};
export type RoundDto = {
    roundNo: number;
    dealerSeat: number;
    status: 'DEALING' | 'PLAYING' | 'SETTLED' | 'ABORTED';
    finishOrder: number[];
    results: RoundResultDto[];
    seedCommit: string;
    seedReveal: string | null;
    startedAt: string;
    endedAt: string | null;
};
export type MatchScoreDto = {
    roundsPlayed: number;
    teams: Array<{
        team: number;
        totalPoints: number;
    }>;
    seats: Array<{
        seatNo: number;
        team: number;
        totalPoints: number;
    }>;
};
export type MatchSummaryDto = {
    id: string;
    roomId: string;
    roomCode: string;
    mode: 'solo' | 'multi';
    status: 'PLAYING' | 'FINISHED' | 'ABORTED';
    ruleSetId: string;
    ruleVersion: string;
    plannedRounds: number;
    roundsPlayed: number;
    winnerTeam: number | null;
    startedAt: string;
    endedAt: string | null;
    players: Array<{
        seatNo: number;
        nickname: string;
        isAi: boolean;
        totalPoints: number;
    }>;
};
export type BgmTrackDto = {
    id: string;
    title: string;
    url: string;
    durationMs: number;
    scene: 'lobby' | 'playing' | 'settle';
    tags: string[];
    license: string;
};
export type BgmPresetDto = {
    id: string;
    name: string;
    defaultVolume: number;
    tracks: BgmTrackDto[];
};
export type AiProfileDto = {
    id: string;
    code: string;
    name: string;
    difficulty: 'easy' | 'normal' | 'hard';
    avatarUrl: string | null;
};
//# sourceMappingURL=rest.d.ts.map