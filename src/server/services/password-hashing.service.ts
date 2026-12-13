import "server-only";

import { hash, verify, type Options } from "@node-rs/argon2";

const ARGON2_OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
} satisfies Options;

export interface PasswordHashingService {
  hash(password: string): Promise<string>;

  verify(password: string, passwordHash: string): Promise<boolean>;
}

export function createPasswordHashingService(): PasswordHashingService {
  return {
    async hash(password) {
      return hash(password, ARGON2_OPTIONS);
    },

    async verify(password, passwordHash) {
      return verify(passwordHash, password);
    },
  };
}
