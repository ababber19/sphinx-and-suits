import { describe, it, expect } from "vitest";
import { calculateBidValue, validateBidCards } from "../src/bid.js";
import { cards } from "./test-helpers.js";

describe("calculateBidValue", () => {
  it("three diamonds = 0", () => {
    expect(calculateBidValue(cards("Ad", "Kd", "Qd"))).toBe(0);
  });

  it("spade + diamond + diamond = 1", () => {
    expect(calculateBidValue(cards("As", "Ad", "Kd"))).toBe(1);
  });

  it("heart + diamond + diamond = 2", () => {
    expect(calculateBidValue(cards("Ah", "Ad", "Kd"))).toBe(2);
  });

  it("heart + spade + diamond = 3", () => {
    expect(calculateBidValue(cards("Ah", "As", "Ad"))).toBe(3);
  });

  it("club + diamond + diamond = 3", () => {
    expect(calculateBidValue(cards("Ac", "Ad", "Kd"))).toBe(3);
  });

  it("heart + heart + diamond = 4", () => {
    expect(calculateBidValue(cards("Ah", "Kh", "Ad"))).toBe(4);
  });

  it("club + spade + diamond = 4", () => {
    expect(calculateBidValue(cards("Ac", "As", "Ad"))).toBe(4);
  });

  it("heart + heart + spade = 5", () => {
    expect(calculateBidValue(cards("Ah", "Kh", "As"))).toBe(5);
  });

  it("three hearts = 6", () => {
    expect(calculateBidValue(cards("Ah", "Kh", "Qh"))).toBe(6);
  });

  it("club + heart + spade = 6", () => {
    expect(calculateBidValue(cards("Ac", "Ah", "As"))).toBe(6);
  });

  it("club + club + diamond = 6", () => {
    expect(calculateBidValue(cards("Ac", "Kc", "Ad"))).toBe(6);
  });

  it("club + heart + heart = 7", () => {
    expect(calculateBidValue(cards("Ac", "Ah", "Kh"))).toBe(7);
  });

  it("club + club + spade = 7", () => {
    expect(calculateBidValue(cards("Ac", "Kc", "As"))).toBe(7);
  });

  it("club + club + heart = 8", () => {
    expect(calculateBidValue(cards("Ac", "Kc", "Ah"))).toBe(8);
  });

  it("three clubs = 9", () => {
    expect(calculateBidValue(cards("Ac", "Kc", "Qc"))).toBe(9);
  });

  it("throws for wrong number of cards", () => {
    expect(() => calculateBidValue(cards("Ac", "Kc"))).toThrow();
  });
});

describe("validateBidCards", () => {
  const hand = cards("Ac", "Kc", "Qc", "Ah", "Kh", "Qh", "As", "Ks", "Qs", "Ad", "Kd", "Qd");

  it("accepts valid bid cards from hand", () => {
    expect(validateBidCards(cards("Ac", "Kc", "Qc"), hand)).toEqual({ valid: true });
  });

  it("rejects wrong number of bid cards", () => {
    const result = validateBidCards(cards("Ac", "Kc"), hand);
    expect(result.valid).toBe(false);
  });

  it("rejects cards not in hand", () => {
    const result = validateBidCards(cards("Ac", "Kc", "6d"), hand);
    expect(result.valid).toBe(false);
  });

  it("rejects duplicate bid cards", () => {
    const result = validateBidCards(cards("Ac", "Ac", "Kc"), hand);
    expect(result.valid).toBe(false);
  });

  it("rejects when hand is wrong size", () => {
    const result = validateBidCards(cards("Ac", "Kc", "Qc"), cards("Ac", "Kc", "Qc"));
    expect(result.valid).toBe(false);
  });
});
