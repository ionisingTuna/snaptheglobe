import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect } from "react";

import { getRoomState } from "@/lib/game.functions";

export const roomKey = (code: string) => ["room", code.toUpperCase()] as const;

/** The room as this player sees it, kept fresh by live pings plus a slow safety refresh. */
export function useRoom(code: string) {
  const fetchState = useServerFn(getRoomState);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: roomKey(code),
    queryFn: () => fetchState({ data: { code } }),
    refetchInterval: 4000,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const roomId = query.data?.kind === "ok" ? query.data.state.roomId : null;

  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    let cleanup = () => {};
    // The ping carries no data: it only tells this phone to ask the server again.
    void import("@/integrations/supabase/client").then(({ supabase }) => {
      if (cancelled) return;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const refresh = () => {
        if (timer) return;
        timer = setTimeout(() => {
          timer = null;
          void queryClient.invalidateQueries({ queryKey: roomKey(code) });
        }, 120);
      };
      let subscribedBefore = false;
      const channel = supabase
        .channel(`room:${roomId}`)
        .on("broadcast", { event: "changed" }, refresh)
        .subscribe((status) => {
          if (status !== "SUBSCRIBED") return;
          if (subscribedBefore) refresh(); // pings missed while offline are not replayed
          subscribedBefore = true;
        });
      cleanup = () => {
        if (timer) clearTimeout(timer);
        void supabase.removeChannel(channel);
      };
    });
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [roomId, code, queryClient]);

  return query;
}
