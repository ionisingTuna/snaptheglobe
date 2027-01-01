import { describe, expect, it } from "vitest";

import { haversineKm, pickWinners } from "@/lib/scoring";

const paris = { lat: 48.8566, lng: 2.3522 };
const london = { lat: 51.5074, lng: -0.1278 };
const tokyo = { lat: 35.6762, lng: 139.6503 };

describe("round scoring", () => {
  it("gives the point to the player whose guess is closest to the real place", () => {
    const eiffel = { lat: 48.85822, lng: 2.2945 };
    const guesses = [
      { playerId: "ana", distanceKm: haversineKm(tokyo, eiffel) },
      { playerId: "ben", distanceKm: haversineKm(paris, eiffel) },
      { playerId: "cy", distanceKm: haversineKm(london, eiffel) },
    ];
    expect(pickWinners(guesses)).toEqual(["ben"]);
  });

  it("gives nobody the point when nobody guessed", () => {
    expect(pickWinners([])).toEqual([]);
  });

  it("gives each player the point on an exact tie", () => {
    expect(
      pickWinners([
        { playerId: "ana", distanceKm: 120 },
        { playerId: "ben", distanceKm: 120 },
        { playerId: "cy", distanceKm: 121 },
      ]),
    ).toEqual(["ana", "ben"]);
  });

  it("measures Paris to London as about 344 km", () => {
    expect(haversineKm(paris, london)).toBeGreaterThan(340);
    expect(haversineKm(paris, london)).toBeLessThan(348);
  });
});
