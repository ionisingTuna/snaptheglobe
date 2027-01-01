import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Crown, Expand, MapPin, Shrink, Timer, Trophy } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { GuessMap, type RevealPin } from "@/components/GuessMap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { roomKey } from "@/hooks/use-room";
import { joinRoom, nextRound, playAgain, startGame, submitGuess } from "@/lib/game.functions";
import type { ActionResult, PlayerView, RoomState } from "@/lib/game-types";
import { formatDistance, type LatLng } from "@/lib/scoring";
import { cn } from "@/lib/utils";

export const bigButton = "h-12 rounded-xl text-base font-bold stamp press";
const NICKNAME_KEY = "pinpoint_nickname";

export function rememberNickname(name: string) {
  try {
    localStorage.setItem(NICKNAME_KEY, name);
  } catch {
    // Private browsing can refuse storage; the nickname just isn't remembered.
  }
}

export function useSavedNickname(): [string, (v: string) => void] {
  const [name, setName] = useState("");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(NICKNAME_KEY);
      if (saved) setName(saved);
    } catch {
      // Nothing saved.
    }
  }, []);
  return [name, setName];
}

/** Runs a host or player action, then refreshes the room; shows the reason when it is refused. */
function useRoomAction<TInput>(code: string, fn: (input: { data: TInput }) => Promise<ActionResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: TInput) => fn({ data }),
    onSuccess: (result) => {
      if (!result.ok) toast.error(result.error);
      void queryClient.invalidateQueries({ queryKey: roomKey(code) });
    },
    onError: () => toast.error("Something went wrong. Please try again."),
  });
}

function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("rounded-2xl bg-card p-5 stamp", className)}>{children}</section>;
}

function Scoreboard({ players, showGuessed }: { players: PlayerView[]; showGuessed?: boolean }) {
  const ranked = useMemo(() => [...players].sort((a, b) => b.score - a.score), [players]);
  return (
    <ul className="divide-y divide-border" aria-label="Scores">
      {ranked.map((p) => (
        <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
          <span className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold stamp-sm",
                p.isYou ? "bg-primary text-primary-foreground" : "bg-sea text-sea-foreground",
              )}
            >
              {p.nickname.slice(0, 1).toUpperCase()}
            </span>
            <span className="truncate font-semibold">
              {p.nickname}
              {p.isYou && <span className="font-normal text-muted-foreground"> (you)</span>}
            </span>
            {p.isHost && <Crown className="size-4 shrink-0 text-gold-foreground" aria-label="Host" />}
            {showGuessed && p.hasGuessed && (
              <Check className="size-4 shrink-0 text-success" aria-label="Locked in" />
            )}
          </span>
          <span className="shrink-0 font-mono text-lg font-bold tabular-nums">{p.score}</span>
        </li>
      ))}
    </ul>
  );
}

export function JoinCard({
  code,
  hostName,
  playerCount,
}: {
  code: string;
  hostName: string | null;
  playerCount: number;
}) {
  const [name, setName] = useSavedNickname();
  const join = useServerFn(joinRoom);
  const action = useRoomAction(code, join);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const nickname = name.trim();
    if (!nickname) return;
    rememberNickname(nickname);
    action.mutate({ code, nickname });
  };
  return (
    <Panel className="mx-auto w-full max-w-md">
      <p className="font-mono text-sm font-bold tracking-widest text-primary">GAME {code}</p>
      <h1 className="mt-1 text-3xl font-extrabold">
        {hostName ? `${hostName} invited you` : "Join this game"}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {playerCount} {playerCount === 1 ? "player is" : "players are"} already in.
      </p>
      <form onSubmit={submit} className="mt-5 grid gap-3">
        <Label htmlFor="join-name">Your nickname</Label>
        <Input
          id="join-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={16}
          autoComplete="nickname"
          className="h-12 rounded-xl border-2 border-foreground bg-background text-base"
          placeholder="e.g. Bren"
        />
        <Button type="submit" disabled={!name.trim() || action.isPending} className={bigButton}>
          Join game
        </Button>
      </form>
    </Panel>
  );
}

export function Lobby({ state }: { state: RoomState }) {
  const start = useServerFn(startGame);
  const action = useRoomAction(state.code, start);
  const [copied, setCopied] = useState(false);
  const host = state.players.find((p) => p.isHost);

  const invite = async () => {
    const url = `${window.location.origin}/room/${state.code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Join my Snap The Globe game", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.message(`Share this code: ${state.code}`);
    }
  };

  return (
    <div className="mx-auto grid w-full max-w-md gap-5">
      <Panel className="text-center">
        <p className="text-sm font-semibold text-muted-foreground">Room code</p>
        <p
          className="mt-1 font-mono text-6xl font-bold tracking-[0.2em] text-primary"
          data-testid="room-code"
        >
          {state.code}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {state.totalRounds} rounds · {state.roundSeconds} seconds each
        </p>
        <Button
          variant="secondary"
          onClick={invite}
          className="mt-4 h-11 w-full rounded-xl font-bold stamp-sm press"
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "Link copied" : "Invite friends"}
        </Button>
      </Panel>

      <Panel>
        <h2 className="text-xl font-extrabold">
          In the room <span className="text-muted-foreground">({state.players.length})</span>
        </h2>
        <Scoreboard players={state.players} />
      </Panel>

      {state.youAreHost ? (
        <Button
          onClick={() => action.mutate({ code: state.code })}
          disabled={action.isPending}
          className={bigButton}
        >
          Start game
        </Button>
      ) : (
        <p className="text-center font-semibold text-muted-foreground" role="status">
          Waiting for {host?.nickname ?? "the host"} to start…
        </p>
      )}
    </div>
  );
}

function Countdown({ deadline, onExpire }: { deadline: number; onExpire: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef<number | null>(null);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, deadline - now);
  useEffect(() => {
    if (left === 0 && fired.current !== deadline) {
      fired.current = deadline;
      onExpireRef.current();
    }
  }, [left, deadline]);
  const seconds = Math.ceil(left / 1000);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-lg font-bold tabular-nums stamp-sm",
        seconds <= 10 ? "bg-primary text-primary-foreground" : "bg-card",
      )}
      role="timer"
      aria-label={`${seconds} seconds left`}
    >
      <Timer className="size-4" />
      {seconds}s
    </span>
  );
}

function RoundHeader({ state, right }: { state: RoomState; right?: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <h1 className="truncate text-2xl font-extrabold">
        Round {state.currentRound}
        <span className="text-muted-foreground"> / {state.totalRounds}</span>
      </h1>
      <div className="shrink-0">{right}</div>
    </div>
  );
}

export function Playing({
  state,
  receivedAt,
  onExpire,
}: {
  state: RoomState;
  receivedAt: number;
  onExpire: () => void;
}) {
  const round = state.round;
  const [pick, setPick] = useState<LatLng | null>(null);
  const [tall, setTall] = useState(false);
  const submit = useServerFn(submitGuess);
  const action = useRoomAction(state.code, submit);
  // The server says how long is left; counting from when that answer arrived
  // keeps every phone in step even when their clocks disagree.
  const deadline = useMemo(() => receivedAt + (round?.msLeft ?? 0), [receivedAt, round?.msLeft]);
  if (!round) return null;

  const locked = round.yourGuess !== null;
  const shown = round.yourGuess ?? pick;
  const guessedCount = state.players.filter((p) => p.hasGuessed).length;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4">
      <RoundHeader state={state} right={<Countdown deadline={deadline} onExpire={onExpire} />} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="relative overflow-hidden rounded-xl bg-muted stamp">
          <img
            src={round.imageUrl}
            alt="Where in the world is this?"
            width={1280}
            height={960}
            fetchPriority="high"
            className={cn(
              "w-full lg:h-[60dvh]",
              tall ? "h-auto object-contain" : "h-[32dvh] object-cover",
            )}
          />
          <Button
            size="icon"
            variant="secondary"
            onClick={() => setTall((v) => !v)}
            className="absolute right-2 bottom-2 rounded-full stamp-sm lg:hidden"
            aria-label={tall ? "Shrink photo" : "Show whole photo"}
          >
            {tall ? <Shrink /> : <Expand />}
          </Button>
        </div>
        <GuessMap
          className="h-[38dvh] lg:h-[60dvh]"
          pick={shown}
          {...(locked ? {} : { onPick: setPick })}
        />
      </div>

      <div className="sticky bottom-3 z-10 grid gap-2">
        {locked ? (
          <p
            role="status"
            className="rounded-xl bg-accent px-4 py-3 text-center font-bold text-accent-foreground stamp"
          >
            Locked in — {guessedCount} of {state.players.length} have guessed
          </p>
        ) : (
          <Button
            disabled={!pick || action.isPending}
            onClick={() => pick && action.mutate({ code: state.code, lat: pick.lat, lng: pick.lng })}
            className={bigButton}
          >
            <MapPin />
            {pick ? "Lock in guess" : "Tap the map to drop your pin"}
          </Button>
        )}
      </div>
    </div>
  );
}

export function Reveal({ state }: { state: RoomState }) {
  const next = useServerFn(nextRound);
  const action = useRoomAction(state.code, next);
  const reveal = state.round?.reveal;
  const byId = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const mapReveal = useMemo(() => {
    if (!reveal) return undefined;
    const pins: RevealPin[] = reveal.guesses.map((g) => ({
      lat: g.lat,
      lng: g.lng,
      label: byId.get(g.playerId)?.nickname ?? "?",
      isWinner: g.isWinner,
      isYou: byId.get(g.playerId)?.isYou ?? false,
    }));
    return { target: { lat: reveal.lat, lng: reveal.lng }, targetLabel: reveal.name, pins };
  }, [reveal, byId]);
  if (!state.round || !reveal || !mapReveal) return null;

  const winners = reveal.guesses.filter((g) => g.isWinner);
  const winnerNames = winners.map((g) => byId.get(g.playerId)?.nickname ?? "Someone").join(" & ");
  const isLast = state.currentRound >= state.totalRounds;
  const host = state.players.find((p) => p.isHost);

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4">
      <RoundHeader state={state} />
      <Panel className="bg-gold text-gold-foreground">
        <p className="text-sm font-bold tracking-wide uppercase">It was</p>
        <h2 className="text-3xl font-extrabold">{reveal.name}</h2>
        <p className="font-semibold">{reveal.country}</p>
        <p className="mt-3 font-bold" role="status">
          {winners.length > 0 && winners[0]
            ? `${winnerNames} ${winners.length > 1 ? "were" : "was"} closest (${formatDistance(winners[0].distanceKm)} away) and ${winners.length > 1 ? "each get" : "gets"} the point.`
            : "Nobody guessed in time, so nobody gets the point."}
        </p>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <GuessMap className="h-[40dvh] lg:h-[60dvh]" pick={null} reveal={mapReveal} />
        <div className="grid content-start gap-4">
          <Panel>
            <h3 className="text-xl font-extrabold">This round</h3>
            {reveal.guesses.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No pins were dropped.</p>
            ) : (
              <ol className="mt-1 divide-y divide-border">
                {reveal.guesses.map((g, i) => (
                  <li
                    key={g.playerId}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5"
                  >
                    <span className="flex min-w-0 items-center gap-2 font-semibold">
                      <span className="w-5 shrink-0 text-muted-foreground">{i + 1}.</span>
                      <span className="truncate">{byId.get(g.playerId)?.nickname ?? "?"}</span>
                      {g.isWinner && (
                        <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
                          +1
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-mono font-bold tabular-nums">
                      {formatDistance(g.distanceKm)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
          <Panel>
            <h3 className="text-xl font-extrabold">Scores</h3>
            <Scoreboard players={state.players} />
          </Panel>
          <figure className="overflow-hidden rounded-xl bg-card stamp">
            <img
              src={state.round.imageUrl}
              alt={reveal.name}
              width={1280}
              height={960}
              loading="lazy"
              className="aspect-video w-full object-cover"
            />
            <figcaption className="px-3 py-2 text-xs text-muted-foreground">
              Photo:{" "}
              <a href={reveal.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                {reveal.credit}
              </a>
            </figcaption>
          </figure>
        </div>
      </div>

      <div className="sticky bottom-3 z-10 grid">
        {state.youAreHost ? (
          <Button
            onClick={() => action.mutate({ code: state.code })}
            disabled={action.isPending}
            className={bigButton}
          >
            {isLast ? "See final scores" : "Next round"}
          </Button>
        ) : (
          <p
            role="status"
            className="rounded-xl bg-card px-4 py-3 text-center font-semibold text-muted-foreground stamp"
          >
            Waiting for {host?.nickname ?? "the host"}…
          </p>
        )}
      </div>
    </div>
  );
}

export function Finished({ state }: { state: RoomState }) {
  const again = useServerFn(playAgain);
  const action = useRoomAction(state.code, again);
  const top = Math.max(0, ...state.players.map((p) => p.score));
  const champions = state.players.filter((p) => p.score === top && top > 0);
  const host = state.players.find((p) => p.isHost);
  return (
    <div className="mx-auto grid w-full max-w-md gap-5">
      <Panel className="bg-gold text-center text-gold-foreground">
        <Trophy className="mx-auto size-10" aria-hidden="true" />
        <h1 className="mt-2 text-3xl font-extrabold">
          {champions.length === 0
            ? "No points scored"
            : `${champions.map((p) => p.nickname).join(" & ")} ${champions.length > 1 ? "win" : "wins"}!`}
        </h1>
        <p className="font-semibold">
          {top} {top === 1 ? "point" : "points"} after {state.totalRounds} rounds
        </p>
      </Panel>
      <Panel>
        <h2 className="text-xl font-extrabold">Final scores</h2>
        <Scoreboard players={state.players} />
      </Panel>
      {state.youAreHost ? (
        <Button
          onClick={() => action.mutate({ code: state.code })}
          disabled={action.isPending}
          className={bigButton}
        >
          Play again
        </Button>
      ) : (
        <p className="text-center font-semibold text-muted-foreground" role="status">
          {host?.nickname ?? "The host"} can start another game.
        </p>
      )}
      <Button asChild variant="ghost" className="font-semibold">
        <Link to="/">Back to home</Link>
      </Button>
    </div>
  );
}
