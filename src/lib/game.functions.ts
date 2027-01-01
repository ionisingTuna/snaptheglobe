import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import * as game from "./game.server";

// The room code comes from a link, so any string may arrive: the handlers treat
// an unknown or malformed code as "no such game" instead of failing.
const codeInput = z.object({ code: z.string().max(20) });
const nickname = z.string().trim().min(1).max(16);

export const createRoom = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        nickname,
        totalRounds: z.union([z.literal(3), z.literal(5), z.literal(10)]),
        roundSeconds: z.union([z.literal(30), z.literal(45), z.literal(60)]),
      })
      .parse(d),
  )
  .handler(async ({ data }) => game.createRoom(data));

export const joinRoom = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ code: z.string().max(20), nickname }).parse(d))
  .handler(async ({ data }) => game.joinRoom(data));

export const getRoomState = createServerFn({ method: "GET" })
  .inputValidator((d) => codeInput.parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    return game.getRoomView(data.code);
  });

export const startGame = createServerFn({ method: "POST" })
  .inputValidator((d) => codeInput.parse(d))
  .handler(async ({ data }) => game.startGame(data.code));

export const nextRound = createServerFn({ method: "POST" })
  .inputValidator((d) => codeInput.parse(d))
  .handler(async ({ data }) => game.nextRound(data.code));

export const playAgain = createServerFn({ method: "POST" })
  .inputValidator((d) => codeInput.parse(d))
  .handler(async ({ data }) => game.playAgain(data.code));

export const submitGuess = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        code: z.string().max(20),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
      .parse(d),
  )
  .handler(async ({ data }) => game.submitGuess(data));
