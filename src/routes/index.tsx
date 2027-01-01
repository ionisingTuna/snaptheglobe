import { useMutation } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import fuji from "@/assets/places/place-26.jpg.asset.json";
import machuPicchu from "@/assets/places/place-19.jpg.asset.json";
import dubrovnik from "@/assets/places/place-09.jpg.asset.json";
import { Wordmark } from "@/components/Brand";
import { bigButton, rememberNickname, useSavedNickname } from "@/components/game/RoomScreens";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createRoom, joinRoom } from "@/lib/game.functions";
import { ROUND_OPTIONS, SECONDS_OPTIONS } from "@/lib/game-types";
import { cn } from "@/lib/utils";

const DESCRIPTION =
  "Everyone sees the same photo from somewhere in the world and drops a pin on the map. The closest guess wins the point. Play live with friends, each on your own phone.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Snap The Globe: guess the place, live with friends" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Snap The Globe: guess the place, live with friends" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const field = "h-12 rounded-xl border-2 border-foreground bg-background text-base";

function Choice<T extends number>({
  legend,
  options,
  value,
  onChange,
  suffix,
}: {
  legend: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  suffix: string;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-3 gap-2">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={o === value}
            onClick={() => onChange(o)}
            className={cn(
              "h-11 cursor-pointer rounded-xl font-bold stamp-sm press",
              o === value ? "bg-sea text-sea-foreground" : "bg-background",
            )}
          >
            {o}
            <span className="font-medium"> {suffix}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Index() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"create" | "join">("create");
  const [name, setName] = useSavedNickname();
  const [code, setCode] = useState("");
  const [rounds, setRounds] = useState<(typeof ROUND_OPTIONS)[number]>(5);
  const [seconds, setSeconds] = useState<(typeof SECONDS_OPTIONS)[number]>(45);
  const create = useServerFn(createRoom);
  const join = useServerFn(joinRoom);

  const go = useMutation({
    mutationFn: async () => {
      const nickname = name.trim();
      rememberNickname(nickname);
      if (mode === "create") {
        return create({ data: { nickname, totalRounds: rounds, roundSeconds: seconds } });
      }
      const roomCode = code.trim().toUpperCase();
      const result = await join({ data: { code: roomCode, nickname } });
      return result.ok ? { ok: true as const, code: roomCode } : result;
    },
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      void navigate({ to: "/room/$code", params: { code: result.code } });
    },
    onError: () => toast.error("Something went wrong. Please try again."),
  });

  const ready = name.trim().length > 0 && (mode === "create" || code.trim().length === 4);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) go.mutate();
  };

  return (
    <div className="mx-auto min-h-dvh w-full max-w-5xl px-4 py-5">
      <header>
        <Wordmark />
      </header>

      <main className="mt-6 grid items-center gap-8 lg:mt-14 lg:grid-cols-2 lg:gap-14">
        <div>
          <h1 className="text-5xl leading-[0.95] font-extrabold text-balance sm:text-6xl">
            One photo. One map. <span className="text-primary">Closest pin wins.</span>
          </h1>
          <p className="mt-4 max-w-md text-lg text-muted-foreground">
            Everyone gets the same photo from somewhere in the world, each on their own phone. Drop
            your pin before time runs out — the nearest guess takes the point.
          </p>

          <div className="relative mt-8 h-44 sm:h-56" aria-hidden="true">
            <img
              src={machuPicchu.url}
              alt=""
              width={640}
              height={427}
              fetchPriority="high"
              className="absolute top-2 left-0 w-[46%] -rotate-6 rounded-lg border-4 border-card object-cover stamp aspect-[4/3]"
            />
            <img
              src={fuji.url}
              alt=""
              width={640}
              height={427}
              className="absolute top-0 left-[28%] z-10 w-[46%] rotate-3 rounded-lg border-4 border-card object-cover stamp aspect-[4/3]"
            />
            <img
              src={dubrovnik.url}
              alt=""
              width={640}
              height={427}
              className="absolute top-6 right-0 w-[44%] rotate-[8deg] rounded-lg border-4 border-card object-cover stamp aspect-[4/3]"
            />
          </div>
        </div>

        <section className="rounded-2xl bg-card p-5 stamp" aria-label="Play">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1" role="tablist">
            {(["create", "join"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  "h-10 cursor-pointer rounded-lg text-sm font-bold transition-colors",
                  mode === m ? "bg-foreground text-background" : "text-muted-foreground",
                )}
              >
                {m === "create" ? "Start a game" : "Join with a code"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="mt-5 grid gap-4">
            {mode === "join" && (
              <div className="grid gap-1.5">
                <Label htmlFor="code">Room code</Label>
                <Input
                  id="code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z]/g, "").toUpperCase())}
                  maxLength={4}
                  autoCapitalize="characters"
                  autoComplete="off"
                  placeholder="ABCD"
                  className={cn(field, "font-mono text-2xl tracking-[0.3em] uppercase")}
                />
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="name">Your nickname</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={16}
                autoComplete="nickname"
                placeholder="e.g. Bren"
                className={field}
              />
            </div>
            {mode === "create" && (
              <>
                <Choice
                  legend="Rounds"
                  options={ROUND_OPTIONS}
                  value={rounds}
                  onChange={setRounds}
                  suffix="rounds"
                />
                <Choice
                  legend="Time per round"
                  options={SECONDS_OPTIONS}
                  value={seconds}
                  onChange={setSeconds}
                  suffix="sec"
                />
              </>
            )}
            <Button type="submit" disabled={!ready || go.isPending} className={bigButton}>
              {mode === "create" ? "Create game" : "Join game"}
            </Button>
          </form>
        </section>
      </main>

      <footer className="mt-10 pb-4 text-center text-xs text-muted-foreground">
        Photos from Wikimedia Commons, credited after each round.
      </footer>
    </div>
  );
}
