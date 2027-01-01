/// <reference types="google.maps" />
import { useEffect, useRef, useState } from "react";

import { loadGoogleMaps, onMapsAuthFailure } from "@/lib/google-maps";
import type { LatLng } from "@/lib/scoring";
import { cn } from "@/lib/utils";

export type RevealPin = LatLng & { label: string; isWinner: boolean; isYou: boolean };

type Props = {
  className?: string;
  /** The pin the player has dropped (guess mode). */
  pick: LatLng | null;
  /** Called when the player taps the map; leave out to make the map read-only. */
  onPick?: (point: LatLng) => void;
  /** After the round: the real place and everyone's pins. */
  reveal?: { target: LatLng; targetLabel: string; pins: RevealPin[] };
};

// Map overlays are drawn by Google on a canvas, so they take plain hex colors
// that mirror the design tokens (primary, success, sea, foreground).
const PIN = { you: "#e2472b", other: "#2f7f99", target: "#2f9e5f", ink: "#1d2340" };

export function GuessMap({ className, pick, onPick, reveal }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const pickMarker = useRef<google.maps.Marker | null>(null);
  const overlays = useRef<(google.maps.Marker | google.maps.Polyline)[]>([]);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const stop = onMapsAuthFailure(() => setFailed(true));
    loadGoogleMaps()
      .then(() => {
        if (cancelled || !boxRef.current || mapRef.current) return;
        const map = new google.maps.Map(boxRef.current, {
          center: { lat: 20, lng: 10 },
          zoom: 1,
          minZoom: 1,
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
          gestureHandling: "greedy",
          draggableCursor: "crosshair",
          backgroundColor: "#a9d3de",
          restriction: {
            latLngBounds: { north: 85, south: -85, west: -180, east: 180 },
          },
        });
        map.addListener("click", (event: google.maps.MapMouseEvent) => {
          const point = event.latLng;
          if (point) onPickRef.current?.({ lat: point.lat(), lng: point.lng() });
        });
        mapRef.current = map;
        setReady(true);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  // The player's own pin while guessing.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (!pick || reveal) {
      pickMarker.current?.setMap(null);
      pickMarker.current = null;
      return;
    }
    if (!pickMarker.current) {
      pickMarker.current = new google.maps.Marker({ map, position: pick });
    } else {
      pickMarker.current.setPosition(pick);
    }
  }, [ready, pick, reveal]);

  // After the round: the real place, every pin, and a line from each pin to it.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    overlays.current.forEach((o) => o.setMap(null));
    overlays.current = [];
    if (!reveal) return;

    const bounds = new google.maps.LatLngBounds();
    bounds.extend(reveal.target);
    for (const pin of reveal.pins) {
      const color = pin.isYou ? PIN.you : PIN.other;
      overlays.current.push(
        new google.maps.Polyline({
          map,
          path: [pin, reveal.target],
          geodesic: true,
          strokeColor: color,
          strokeOpacity: 0.9,
          strokeWeight: pin.isWinner ? 4 : 2,
        }),
        new google.maps.Marker({
          map,
          position: pin,
          title: pin.label,
          label: { text: pin.label.slice(0, 1).toUpperCase(), color: "#ffffff", fontWeight: "700" },
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 13,
            fillColor: color,
            fillOpacity: 1,
            strokeColor: PIN.ink,
            strokeWeight: 2,
          },
        }),
      );
      bounds.extend(pin);
    }
    overlays.current.push(
      new google.maps.Marker({
        map,
        position: reveal.target,
        title: reveal.targetLabel,
        zIndex: 999,
        label: { text: "★", color: "#ffffff", fontSize: "16px" },
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 15,
          fillColor: PIN.target,
          fillOpacity: 1,
          strokeColor: PIN.ink,
          strokeWeight: 2,
        },
      }),
    );
    if (reveal.pins.length === 0) {
      map.setCenter(reveal.target);
      map.setZoom(4);
    } else {
      map.fitBounds(bounds, 48);
    }
  }, [ready, reveal]);

  return (
    <div className={cn("relative overflow-hidden rounded-xl bg-accent stamp", className)}>
      <div ref={boxRef} className="absolute inset-0" data-testid="guess-map" />
      {!ready && !failed && (
        <div className="absolute inset-0 grid place-items-center text-sm font-medium text-muted-foreground">
          Unfolding the map…
        </div>
      )}
      {failed && (
        <div
          role="alert"
          className="absolute inset-0 grid place-items-center bg-accent p-6 text-center text-sm font-medium"
        >
          The map can't load in this window. Open the game link directly in your browser to play.
        </div>
      )}
    </div>
  );
}
