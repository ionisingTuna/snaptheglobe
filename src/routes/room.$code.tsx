import { createFileRoute, Link } from "@tanstack/react-router";

import { Wordmark } from "@/components/Brand";
import { Finished, JoinCard, Lobby, Playing, Reveal } from "@/components/game/RoomScreens";
import { Button } from "@/components/ui/button";
import { useRoom } from "@/hooks/use-room";

export const Route = createFileRoute("/room/$code")({
  head: ({ params }) => ({
    meta: [
      { title: `Game ${params.code.toUpperCase()} — Pinpoint` },
      { name: "description", content: "Join this Pinpoint game and guess where the photo was taken." },
      { property: "og:title", content: "Join my Pinpoint game" },
      { property: "og:description", content: "Guess where the photo was taken. Closest pin wins." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RoomPage,
});

function RoomPage() {
  const { code } = Route.useParams();
  const room = useRoom(code);
  const view = room.data;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-5 px-4 py-4">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <Link to="/" aria-label="Pinpoint home">
          <Wordmark />
        </Link>
        {view?.kind === "ok" && (
          <span className="shrink-0 rounded-full bg-card px-3 py-1 font-mono text-sm font-bold tracking-widest stamp-sm">
            {view.state.code}
          </span>
        )}
      </header>

      <main className="flex-1 pb-6">
        {!view && room.isError && (
          <Message title="Can't reach the game" body="Check your connection and try again.">
            <Button onClick={() => room.refetch()} className="mt-4 font-bold">
              Try again
            </Button>
          </Message>
        )}
        {!view && !room.isError && (
          <p className="py-20 text-center font-semibold text-muted-foreground" role="status">
            Finding your game…
          </p>
        )}
        {view?.kind === "not_found" && (
          <Message
            title="No game with that code"
            body="Check the code with whoever invited you, or start a new game."
          >
            <Button asChild className="mt-4 font-bold">
              <Link to="/">Back to home</Link>
            </Button>
          </Message>
        )}
        {view?.kind === "join" && (
          <JoinCard code={view.code} hostName={view.hostName} playerCount={view.playerCount} />
        )}
        {view?.kind === "ok" && view.state.status === "lobby" && <Lobby state={view.state} />}
        {view?.kind === "ok" && view.state.status === "playing" && (
          <Playing
            key={view.state.currentRound}
            state={view.state}
            receivedAt={room.dataUpdatedAt}
            onExpire={() => void room.refetch()}
          />
        )}
        {view?.kind === "ok" && view.state.status === "reveal" && <Reveal state={view.state} />}
        {view?.kind === "ok" && view.state.status === "finished" && <Finished state={view.state} />}
      </main>
    </div>
  );
}

function Message({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-md rounded-2xl bg-card p-6 text-center stamp">
      <h1 className="text-2xl font-extrabold">{title}</h1>
      <p className="mt-2 text-muted-foreground">{body}</p>
      {children}
    </div>
  );
}
