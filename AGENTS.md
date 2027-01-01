<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Architecture

- Players have no accounts: a random id in an httpOnly cookie (`src/lib/game.server.ts`) identifies each phone. Why: joining must take a room code and a nickname, nothing else.
- All game tables are locked to the server; every read and write goes through `src/lib/game.functions.ts`. Why: the answer and other players' pins must not reach a phone before the round ends.
- Live updates are a data-free broadcast ping per room (database triggers call `ring_room`), after which each phone refetches its own view; a slow poll is the fallback. Why: phones are not signed in, so row changes are never sent to them.
- Round scoring lives in `src/lib/scoring.ts` and is unit-tested; `reveal_round` in the database only guarantees a round ends once.
- Location photos are CDN assets (`src/assets/places/*.asset.json`) with opaque filenames. Why: a filename must not give the place away.
