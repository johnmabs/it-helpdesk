const INITIAL_DELAY_MS = 5_000;
const MAX_DELAY_MS = 60 * 60 * 1_000;
const JITTER_FACTOR = 0.2;

export type FileDeletionRetryPolicy = {
  getNextAvailableAt(attempt: number, now?: Date): Date;
};

type FileDeletionRetryPolicyOptions = {
  random?: () => number;
};

export function createFileDeletionRetryPolicy(
  options: FileDeletionRetryPolicyOptions = {},
): FileDeletionRetryPolicy {
  const random = options.random ?? Math.random;

  return {
    getNextAvailableAt(attempt: number, now = new Date()): Date {
      if (!Number.isSafeInteger(attempt) || attempt < 1) {
        throw new RangeError("The attempt must be a positive safe integer.");
      }

      if (Number.isNaN(now.getTime())) {
        throw new RangeError("A valid reference date is required.");
      }

      const randomValue = random();

      if (
        !Number.isFinite(randomValue) ||
        randomValue < 0 ||
        randomValue >= 1
      ) {
        throw new RangeError(
          "The random generator must return a value between 0 and 1.",
        );
      }

      const exponentialDelay = INITIAL_DELAY_MS * 2 ** (attempt - 1);

      const baseDelay = Math.min(exponentialDelay, MAX_DELAY_MS);

      const jitterMultiplier =
        1 - JITTER_FACTOR + randomValue * JITTER_FACTOR * 2;

      const delay = Math.min(
        Math.round(baseDelay * jitterMultiplier),
        MAX_DELAY_MS,
      );

      return new Date(now.getTime() + delay);
    },
  };
}

export const fileDeletionRetryPolicy = createFileDeletionRetryPolicy();
