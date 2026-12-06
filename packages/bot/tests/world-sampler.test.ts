import { describe, it, expect } from "vitest";
import type { Card, Suit, PlayerId } from "@ninety-nine/types";
import { sampleWorld } from "../src/world-sampler.js";
import type { BotObservation } from "../src/types.js";

// function c(notation: string): Card {
//   const suitMap: Record<string, Card["suit"]> = {
//     c: "clubs", h: "hearts", s: "spades", d: "diamonds",
//   };
//   const rankMap: Record<string, Card["rank"]> = {
//     A: "A", K: "K", Q: "Q", J: "J", T: "10", "10": "10", "9": "9", "8": "8", "7": "7", "6": "6",
//   };
//   const suitChar = notation[notation.length - 1];
//   const rankStr = notation.slice(0, -1);
//   return { suit: suitMap[suitChar], rank: rankMap[rankStr] };
// }

// function seededRng(seed: number): () => number {
//   let s = seed | 0;
//   return () => {
//     s = (s + 0x6d2b79f5) | 0;
//     let t = Math.imul(s ^ (s >>> 15), 1 | s);
//     t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
//     return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
//   };
// }

// function createObs(overrides: Partial<BotObservation> = {}): BotObservation {
//   return {
//     myHand: [],
//     trump: "hearts",
//     myBid: 3,
//     myTricksWon: 0,
//     tricksRemaining: 9,
//     knownVoids: new Map(),
//     cardsPlayed: [],
//     cardsRemaining: new Map([["p2", 9], ["p3", 9]]),
//     highCardsOut: new Map(),
//     opponentBids: new Map([["p2", null], ["p3", null]]),
//     opponentRevealedHands: new Map([["p2", null], ["p3", null]]),
//     ...overrides,
//   };
// }

// describe("sampleWorld", () => {
//   it("distributes correct number of cards to each opponent", () => {
//     const myHand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("Th"), c("9h"), c("8h"), c("7h"), c("6h")];
//     const obs = createObs({ myHand, cardsPlayed: [] });
//     const world = sampleWorld(obs, ["p2", "p3"], seededRng(42));

//     expect(world).not.toBeNull();
//     expect(world!.hands.get("p2")!.length).toBe(9);
//     expect(world!.hands.get("p3")!.length).toBe(9);
//   });

//   it("does not include cards from bot's hand or played cards", () => {
//     const myHand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("Th"), c("9h"), c("8h"), c("7h"), c("6h")];
//     const played = [c("As"), c("Ks"), c("Qs")];
//     const obs = createObs({ myHand, cardsPlayed: played, cardsRemaining: new Map([["p2", 8], ["p3", 7]]) });
//     const world = sampleWorld(obs, ["p2", "p3"], seededRng(42));

//     expect(world).not.toBeNull();
//     const allDealt = [...world!.hands.get("p2")!, ...world!.hands.get("p3")!];
//     for (const card of myHand) {
//       expect(allDealt.some((d) => d.suit === card.suit && d.rank === card.rank)).toBe(false);
//     }
//     for (const card of played) {
//       expect(allDealt.some((d) => d.suit === card.suit && d.rank === card.rank)).toBe(false);
//     }
//   });

//   it("respects void constraints", () => {
//     const myHand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("Th"), c("9h"), c("8h"), c("7h"), c("6h")];
//     const knownVoids = new Map<PlayerId, Set<Suit>>([
//       ["p2", new Set(["clubs"])],
//       ["p3", new Set()],
//     ]);
//     const obs = createObs({ myHand, knownVoids });

//     for (let seed = 0; seed < 20; seed++) {
//       const world = sampleWorld(obs, ["p2", "p3"], seededRng(seed));
//       if (world) {
//         const p2Hand = world.hands.get("p2")!;
//         expect(p2Hand.some((c) => c.suit === "clubs")).toBe(false);
//       }
//     }
//   });

//   it("uses revealed hands exactly when available", () => {
//     const myHand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("Th"), c("9h"), c("8h"), c("7h"), c("6h")];
//     const revealedHand = [c("As"), c("Ks"), c("Qs"), c("Js"), c("Ts"), c("9s"), c("8s"), c("7s"), c("6s")];
//     const obs = createObs({
//       myHand,
//       opponentRevealedHands: new Map([["p2", revealedHand], ["p3", null]]),
//     });
//     const world = sampleWorld(obs, ["p2", "p3"], seededRng(42));

//     expect(world).not.toBeNull();
//     expect(world!.hands.get("p2")).toEqual(revealedHand);
//     expect(world!.hands.get("p3")!.length).toBe(9);
//   });

//   it("is deterministic with seeded RNG", () => {
//     const myHand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("Th"), c("9h"), c("8h"), c("7h"), c("6h")];
//     const obs = createObs({ myHand });

//     const w1 = sampleWorld(obs, ["p2", "p3"], seededRng(42));
//     const w2 = sampleWorld(obs, ["p2", "p3"], seededRng(42));

//     expect(w1).not.toBeNull();
//     expect(w2).not.toBeNull();
//     expect(w1!.hands.get("p2")).toEqual(w2!.hands.get("p2"));
//     expect(w1!.hands.get("p3")).toEqual(w2!.hands.get("p3"));
//   });

//   it("handles mid-game with fewer cards remaining", () => {
//     const myHand = [c("Ah"), c("Kh"), c("Qh")];
//     const played = [
//       c("As"), c("Ks"), c("Qs"), c("Js"), c("Ts"), c("9s"),
//       c("Ad"), c("Kd"), c("Qd"), c("Jd"), c("Td"), c("9d"),
//       c("Ac"), c("Kc"), c("Qc"), c("Jc"), c("Tc"), c("9c"),
//     ];
//     const obs = createObs({
//       myHand,
//       cardsPlayed: played,
//       cardsRemaining: new Map([["p2", 3], ["p3", 3]]),
//     });
//     const world = sampleWorld(obs, ["p2", "p3"], seededRng(42));

//     expect(world).not.toBeNull();
//     expect(world!.hands.get("p2")!.length).toBe(3);
//     expect(world!.hands.get("p3")!.length).toBe(3);
//   });

//   it("all dealt cards are unique", () => {
//     const myHand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("Th"), c("9h"), c("8h"), c("7h"), c("6h")];
//     const obs = createObs({ myHand });
//     const world = sampleWorld(obs, ["p2", "p3"], seededRng(42));

//     expect(world).not.toBeNull();
//     const all = [...world!.hands.get("p2")!, ...world!.hands.get("p3")!];
//     const keys = all.map((c) => `${c.rank}-${c.suit}`);
//     expect(new Set(keys).size).toBe(keys.length);
//   });
// });
