import { getCookie, setCookie } from "@tanstack/react-start/server";

import { supabaseAdmin } from "@/integrations/supabase/client.server";

import type { ActionResult, CreateResult, RoomState, RoomStatus, RoomView } from "./game-types";
import { MAX_PLAYERS } from "./game-types";
import { haversineKm, pickWinners } from "./scoring";

const DEVICE_COOKIE = "pinpoint_device";
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LATE_GUESS_GRACE_MS = 1500;

function fail(context: string, error: { message: string }): never {
  console.error(`[pinpoint] ${context}: ${error.message}`);
  throw new Error("Something went wrong. Please try again.");
}

function randomInt(max: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] ?? 0) % max;
}

/** Each phone is recognised by a random id kept in a cookie page scripts cannot read. */
function deviceId(create: boolean): string | null {
  const existing = getCookie(DEVICE_COOKIE);
  if (existing && /^[0-9a-f-]{36,80}$/.test(existing)) return existing;
  if (!create) return null;
  const id = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
  setCookie(DEVICE_COOKIE, id, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    partitioned: true,
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });
  return id;
}

function normalizeCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return /^[A-Z]{4}$/.test(code) ? code : null;
}

async function findRoom(rawCode: string) {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const { data, error } = await supabaseAdmin
    .from("rooms")
    .select("*")
    .eq("code", code)
    .maybeSingle();
  if (error) fail("find room", error);
  return data;
}

async function findPlayer(roomId: string, device: string | null) {
  if (!device) return null;
  const { data, error } = await supabaseAdmin
    .from("players")
    .select("*")
    .eq("room_id", roomId)
    .eq("device_id", device)
    .maybeSingle();
  if (error) fail("find player", error);
  return data;
}

async function currentRound(roomId: string, roundNumber: number) {
  if (roundNumber < 1) return null;
  const { data, error } = await supabaseAdmin
    .from("rounds")
    .select("*")
    .eq("room_id", roomId)
    .eq("round_number", roundNumber)
    .maybeSingle();
  if (error) fail("find round", error);
  return data;
}

async function roundGuesses(roundId: string) {
  const { data, error } = await supabaseAdmin
    .from("guesses")
    .select("player_id, lat, lng, distance_km, is_winner")
    .eq("round_id", roundId);
  if (error) fail("list guesses", error);
  return data;
}

async function revealRound(roundId: string, guesses: { player_id: string; distance_km: number }[]) {
  const winners = pickWinners(
    guesses.map((g) => ({ playerId: g.player_id, distanceKm: g.distance_km })),
  );
  const { error } = await supabaseAdmin.rpc("reveal_round", {
    p_round_id: roundId,
    p_winner_player_ids: winners,
  });
  if (error) fail("reveal round", error);
}

async function startRound(roomId: string, roundNumber: number, roundSeconds: number) {
  const [used, all] = await Promise.all([
    supabaseAdmin.from("rounds").select("location_id").eq("room_id", roomId),
    supabaseAdmin.from("locations").select("id"),
  ]);
  if (used.error) fail("used locations", used.error);
  if (all.error) fail("list locations", all.error);
  const usedIds = new Set(used.data.map((r) => r.location_id));
  const fresh = all.data.filter((l) => !usedIds.has(l.id));
  const pool = fresh.length > 0 ? fresh : all.data;
  const pick = pool[randomInt(pool.length)];
  if (!pick) throw new Error("No places to play with yet.");

  const insert = await supabaseAdmin.from("rounds").insert({
    room_id: roomId,
    round_number: roundNumber,
    location_id: pick.id,
    ends_at: new Date(Date.now() + roundSeconds * 1000).toISOString(),
  });
  // A double tap on "start" tries to create the same round twice; the second one is a no-op.
  if (insert.error && insert.error.code !== "23505") fail("start round", insert.error);
  if (insert.error) return;

  const update = await supabaseAdmin
    .from("rooms")
    .update({ status: "playing", current_round: roundNumber })
    .eq("id", roomId);
  if (update.error) fail("update room", update.error);
}

export async function createRoom(input: {
  nickname: string;
  totalRounds: number;
  roundSeconds: number;
}): Promise<CreateResult> {
  const device = deviceId(true);
  if (!device) return { ok: false, error: "Could not start a game on this device." };

  for (let attempt = 0; attempt < 6; attempt++) {
    const code = Array.from({ length: 4 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join(
      "",
    );
    const room = await supabaseAdmin
      .from("rooms")
      .insert({ code, total_rounds: input.totalRounds, round_seconds: input.roundSeconds })
      .select("id")
      .single();
    if (room.error) {
      if (room.error.code === "23505") continue;
      fail("create room", room.error);
    }
    const player = await supabaseAdmin
      .from("players")
      .insert({ room_id: room.data.id, device_id: device, nickname: input.nickname })
      .select("id")
      .single();
    if (player.error) fail("create host", player.error);
    const host = await supabaseAdmin
      .from("rooms")
      .update({ host_player_id: player.data.id })
      .eq("id", room.data.id);
    if (host.error) fail("set host", host.error);
    return { ok: true, code };
  }
  return { ok: false, error: "Could not create a game right now. Please try again." };
}

export async function joinRoom(input: { code: string; nickname: string }): Promise<ActionResult> {
  const room = await findRoom(input.code);
  if (!room) return { ok: false, error: "No game with that code." };
  const device = deviceId(true);
  if (!device) return { ok: false, error: "Could not join on this device." };

  const existing = await findPlayer(room.id, device);
  if (existing) {
    const rename = await supabaseAdmin
      .from("players")
      .update({ nickname: input.nickname })
      .eq("id", existing.id);
    if (rename.error) fail("rename player", rename.error);
    return { ok: true };
  }

  const { count, error } = await supabaseAdmin
    .from("players")
    .select("id", { count: "exact", head: true })
    .eq("room_id", room.id);
  if (error) fail("count players", error);
  if ((count ?? 0) >= MAX_PLAYERS) return { ok: false, error: "This game is full." };

  const insert = await supabaseAdmin
    .from("players")
    .insert({ room_id: room.id, device_id: device, nickname: input.nickname });
  if (insert.error) fail("join room", insert.error);
  return { ok: true };
}

export async function getRoomView(rawCode: string, retried = false): Promise<RoomView> {
  const room = await findRoom(rawCode);
  if (!room) return { kind: "not_found" };

  const playersRes = await supabaseAdmin
    .from("players")
    .select("id, nickname, score, device_id, joined_at")
    .eq("room_id", room.id)
    .order("joined_at", { ascending: true });
  if (playersRes.error) fail("list players", playersRes.error);
  const players = playersRes.data;

  const device = deviceId(false);
  const me = players.find((p) => p.device_id === device);
  if (!me) {
    const host = players.find((p) => p.id === room.host_player_id);
    return {
      kind: "join",
      code: room.code,
      playerCount: players.length,
      hostName: host?.nickname ?? null,
    };
  }

  const round = await currentRound(room.id, room.current_round);
  const guesses = round ? await roundGuesses(round.id) : [];

  // Rounds end on their own: the first phone to ask after time is up (or after
  // everyone has guessed) closes the round. The database makes sure it happens once.
  if (room.status === "playing" && round && !round.revealed_at && !retried) {
    const timeUp = Date.now() >= new Date(round.ends_at).getTime();
    const everyoneGuessed = players.length > 0 && guesses.length >= players.length;
    if (timeUp || everyoneGuessed) {
      await revealRound(round.id, guesses);
      return getRoomView(rawCode, true);
    }
  }

  let roundView: RoomState["round"] = null;
  if (round) {
    const locRes = await supabaseAdmin
      .from("locations")
      .select("name, country, lat, lng, image_url, credit, source_url")
      .eq("id", round.location_id)
      .single();
    if (locRes.error) fail("load location", locRes.error);
    const loc = locRes.data;
    const mine = guesses.find((g) => g.player_id === me.id);
    const revealed = round.revealed_at !== null;
    roundView = {
      number: round.round_number,
      imageUrl: loc.image_url,
      msLeft: revealed ? 0 : Math.max(0, new Date(round.ends_at).getTime() - Date.now()),
      yourGuess: mine ? { lat: mine.lat, lng: mine.lng } : null,
      // The answer and everyone's pins only leave the server once the round is over.
      reveal: revealed
        ? {
            name: loc.name,
            country: loc.country,
            lat: loc.lat,
            lng: loc.lng,
            credit: loc.credit,
            sourceUrl: loc.source_url,
            guesses: guesses
              .map((g) => ({
                playerId: g.player_id,
                lat: g.lat,
                lng: g.lng,
                distanceKm: g.distance_km,
                isWinner: g.is_winner,
              }))
              .sort((a, b) => a.distanceKm - b.distanceKm),
          }
        : null,
    };
  }

  const guessed = new Set(guesses.map((g) => g.player_id));
  return {
    kind: "ok",
    state: {
      roomId: room.id,
      code: room.code,
      status: room.status as RoomStatus,
      currentRound: room.current_round,
      totalRounds: room.total_rounds,
      roundSeconds: room.round_seconds,
      youAreHost: room.host_player_id === me.id,
      players: players.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        score: p.score,
        isHost: p.id === room.host_player_id,
        isYou: p.id === me.id,
        hasGuessed: guessed.has(p.id),
      })),
      round: roundView,
    },
  };
}

async function hostRoom(rawCode: string) {
  const room = await findRoom(rawCode);
  if (!room) return null;
  const me = await findPlayer(room.id, deviceId(false));
  if (!me || room.host_player_id !== me.id) return null;
  return room;
}

const HOST_ONLY: ActionResult = { ok: false, error: "Only the host can do that." };

export async function startGame(rawCode: string): Promise<ActionResult> {
  const room = await hostRoom(rawCode);
  if (!room) return HOST_ONLY;
  if (room.status !== "lobby") return { ok: true };
  await startRound(room.id, 1, room.round_seconds);
  return { ok: true };
}

export async function nextRound(rawCode: string): Promise<ActionResult> {
  const room = await hostRoom(rawCode);
  if (!room) return HOST_ONLY;
  if (room.status !== "reveal") return { ok: true };
  if (room.current_round >= room.total_rounds) {
    const done = await supabaseAdmin.from("rooms").update({ status: "finished" }).eq("id", room.id);
    if (done.error) fail("finish game", done.error);
    return { ok: true };
  }
  await startRound(room.id, room.current_round + 1, room.round_seconds);
  return { ok: true };
}

export async function playAgain(rawCode: string): Promise<ActionResult> {
  const room = await hostRoom(rawCode);
  if (!room) return HOST_ONLY;
  if (room.status !== "finished") return { ok: true };
  const clear = await supabaseAdmin.from("rounds").delete().eq("room_id", room.id);
  if (clear.error) fail("clear rounds", clear.error);
  const reset = await supabaseAdmin.from("players").update({ score: 0 }).eq("room_id", room.id);
  if (reset.error) fail("reset scores", reset.error);
  const lobby = await supabaseAdmin
    .from("rooms")
    .update({ status: "lobby", current_round: 0 })
    .eq("id", room.id);
  if (lobby.error) fail("reopen lobby", lobby.error);
  return { ok: true };
}

export async function submitGuess(input: {
  code: string;
  lat: number;
  lng: number;
}): Promise<ActionResult> {
  const room = await findRoom(input.code);
  if (!room) return { ok: false, error: "This game no longer exists." };
  const me = await findPlayer(room.id, deviceId(false));
  if (!me) return { ok: false, error: "You are not in this game." };
  const round = await currentRound(room.id, room.current_round);
  const tooLate = { ok: false as const, error: "Too late — this round is over." };
  if (room.status !== "playing" || !round || round.revealed_at) return tooLate;
  if (Date.now() > new Date(round.ends_at).getTime() + LATE_GUESS_GRACE_MS) return tooLate;

  const loc = await supabaseAdmin
    .from("locations")
    .select("lat, lng")
    .eq("id", round.location_id)
    .single();
  if (loc.error) fail("load location", loc.error);

  const insert = await supabaseAdmin.from("guesses").insert({
    round_id: round.id,
    player_id: me.id,
    lat: input.lat,
    lng: input.lng,
    distance_km: haversineKm({ lat: input.lat, lng: input.lng }, loc.data),
  });
  if (insert.error) {
    if (insert.error.code === "23505") return { ok: false, error: "You already locked in a guess." };
    fail("save guess", insert.error);
  }

  const [guesses, playerCount] = await Promise.all([
    roundGuesses(round.id),
    supabaseAdmin.from("players").select("id", { count: "exact", head: true }).eq("room_id", room.id),
  ]);
  if (playerCount.error) fail("count players", playerCount.error);
  if (guesses.length >= (playerCount.count ?? 0)) await revealRound(round.id, guesses);
  return { ok: true };
}
