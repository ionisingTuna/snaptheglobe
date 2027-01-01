export type RoomStatus = "lobby" | "playing" | "reveal" | "finished";

export type PlayerView = {
  id: string;
  nickname: string;
  score: number;
  isHost: boolean;
  isYou: boolean;
  hasGuessed: boolean;
};

export type RevealView = {
  name: string;
  country: string;
  lat: number;
  lng: number;
  credit: string;
  sourceUrl: string;
  guesses: { playerId: string; lat: number; lng: number; distanceKm: number; isWinner: boolean }[];
};

export type RoundView = {
  number: number;
  imageUrl: string;
  msLeft: number;
  yourGuess: { lat: number; lng: number } | null;
  reveal: RevealView | null;
};

export type RoomState = {
  roomId: string;
  code: string;
  status: RoomStatus;
  currentRound: number;
  totalRounds: number;
  roundSeconds: number;
  youAreHost: boolean;
  players: PlayerView[];
  round: RoundView | null;
};

export type RoomView =
  | { kind: "not_found" }
  | { kind: "join"; code: string; playerCount: number; hostName: string | null }
  | { kind: "ok"; state: RoomState };

export type ActionResult = { ok: true } | { ok: false; error: string };
export type CreateResult = { ok: true; code: string } | { ok: false; error: string };

export const ROUND_OPTIONS = [3, 5, 10] as const;
export const SECONDS_OPTIONS = [30, 45, 60] as const;
export const MAX_PLAYERS = 12;
