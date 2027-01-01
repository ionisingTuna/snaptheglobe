# Snap The Globe

A live multiplayer guessing game for phones. Every player in a room gets the same random photo from somewhere in the world, everyone guesses where it was taken, and the closest guess takes the point. No accounts, no downloads: players join a room from the browser.

**Play it:** https://snaptheglobe.lovable.app

## How a round works

1. One player creates a room and shares the room code.
2. Everyone else joins from their own phone with that code.
3. A photo appears on every screen at the same time.
4. Each player drops a guess on the map.
5. Guesses are revealed together and scored by distance; the closest guess wins the round.
6. Scores carry across rounds until the group stops.

All room state, turns and scores sync live, so every phone stays on the same round without refreshing.

## Stack

- React and TanStack Start (TypeScript, Vite)
- Supabase for Postgres, realtime channels and server functions
- Tailwind CSS with Radix UI primitives
- Vitest for tests

## Run it locally

You need Node.js and npm.

```sh
npm install
npm run dev
```

The dev server reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from `.env`. Those are the publishable Supabase values, protected by row level security; never put a service role key in a client build.

Other scripts: `npm run build`, `npm run test`, `npm run lint`.

## Licence

No licence file yet.
