import { describe, expect, it } from "vitest";

import { createFileDeletionRetryPolicy } from "./file-deletion-retry.policy";

describe("fileDeletionRetryPolicy", () => {
  const now = new Date("2026-12-02T08:00:00.000Z");

  describe("getNextAvailableAt", () => {
    it.each([
      [1, 5_000],
      [2, 10_000],
      [3, 20_000],
      [4, 40_000],
      [5, 80_000],
      [6, 160_000],
    ])("calculates the exponential delay for attempt %i", (attempt, delay) => {
      const policy = createFileDeletionRetryPolicy({
        random: () => 0.5,
      });

      const result = policy.getNextAvailableAt(attempt, now);

      expect(result.getTime()).toBe(now.getTime() + delay);
    });

    it("applies the minimum jitter of -20%", () => {
      const policy = createFileDeletionRetryPolicy({
        random: () => 0,
      });

      const result = policy.getNextAvailableAt(1, now);

      expect(result.getTime()).toBe(now.getTime() + 4_000);
    });

    it("applies the maximum jitter of +20%", () => {
      const policy = createFileDeletionRetryPolicy({
        random: () => 0.999999999,
      });

      const result = policy.getNextAvailableAt(1, now);

      expect(result.getTime()).toBe(now.getTime() + 6_000);
    });

    it("caps the delay at one hour including jitter", () => {
      const policy = createFileDeletionRetryPolicy({
        random: () => 0.999999999,
      });

      const result = policy.getNextAvailableAt(20, now);

      expect(result.getTime()).toBe(now.getTime() + 60 * 60 * 1_000);
    });

    it("does not mutate the reference date", () => {
      const originalTime = now.getTime();

      const policy = createFileDeletionRetryPolicy({
        random: () => 0.5,
      });

      policy.getNextAvailableAt(1, now);

      expect(now.getTime()).toBe(originalTime);
    });

    it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
      "rejects an invalid attempt: %s",
      (attempt) => {
        const policy = createFileDeletionRetryPolicy({
          random: () => 0.5,
        });

        expect(() => policy.getNextAvailableAt(attempt, now)).toThrow(
          RangeError,
        );
      },
    );

    it("rejects an invalid reference date", () => {
      const policy = createFileDeletionRetryPolicy({
        random: () => 0.5,
      });

      expect(() => policy.getNextAvailableAt(1, new Date(Number.NaN))).toThrow(
        RangeError,
      );
    });

    it.each([-0.1, 1, Number.NaN, Number.POSITIVE_INFINITY])(
      "rejects an invalid random value: %s",
      (randomValue) => {
        const policy = createFileDeletionRetryPolicy({
          random: () => randomValue,
        });

        expect(() => policy.getNextAvailableAt(1, now)).toThrow(RangeError);
      },
    );
  });
});
