import { describe, expect, it, vi } from "vitest";

import { createPasswordHashingService } from "./password-hashing.service";

vi.mock("server-only", () => ({}));

describe("PasswordHashingService", () => {
  const service = createPasswordHashingService();

  const password = "StrongPassword!2026";

  describe("hash", () => {
    it("generates an Argon2id hash with the expected parameters", async () => {
      const passwordHash = await service.hash(password);

      expect(passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    });

    it("generates different hashes for the same password", async () => {
      const firstHash = await service.hash(password);
      const secondHash = await service.hash(password);

      expect(firstHash).not.toBe(secondHash);
    });
  });

  describe("verify", () => {
    it("accepts the correct password", async () => {
      const passwordHash = await service.hash(password);

      await expect(service.verify(password, passwordHash)).resolves.toBe(true);
    });

    it("rejects an incorrect password", async () => {
      const passwordHash = await service.hash(password);

      await expect(
        service.verify("IncorrectPassword!2026", passwordHash),
      ).resolves.toBe(false);
    });

    it("preserves password whitespace", async () => {
      const passwordWithWhitespace = ` ${password} `;
      const passwordHash = await service.hash(passwordWithWhitespace);

      await expect(
        service.verify(passwordWithWhitespace, passwordHash),
      ).resolves.toBe(true);

      await expect(service.verify(password, passwordHash)).resolves.toBe(false);
    });
  });
});
