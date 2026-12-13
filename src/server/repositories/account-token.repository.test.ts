import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  create: vi.fn(),
  updateMany: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    accountToken: prismaMocks,
  },
}));

import { Prisma } from "../../../generated/prisma/client";

import {
  accountTokenRepository,
  createAccountTokenRepository,
  type AccountTokenRecord,
  type CreateAccountTokenData,
} from "./account-token.repository";

import type { PrismaClientOrTransaction } from "./repository.types";

import { AccountTokenRepositoryError } from "./account-token.repository.errors";

const accountToken: AccountTokenRecord = {
  id: "account-token-123",
  userId: "user-123",
  type: "PASSWORD_RESET",
  createdAt: new Date("2026-12-13T08:00:00.000Z"),
  expiresAt: new Date("2026-12-13T09:00:00.000Z"),
  usedAt: null,
};

const accountTokenSelect = {
  id: true,
  userId: true,
  type: true,
  createdAt: true,
  expiresAt: true,
  usedAt: true,
};

const createData: CreateAccountTokenData = {
  userId: accountToken.userId,
  tokenHash: "account-token-hash",
  type: accountToken.type,
  expiresAt: accountToken.expiresAt,
};

describe("accountTokenRepository", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("create", () => {
    it("creates a token without exposing its hash", async () => {
      prismaMocks.create.mockResolvedValue(accountToken);

      const result = await accountTokenRepository.create(createData);

      expect(result).toEqual(accountToken);
      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: createData,
        select: accountTokenSelect,
      });
    });

    it("wraps duplicate token hash errors", async () => {
      prismaMocks.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Prisma test error", {
          code: "P2002",
          clientVersion: "7.10.1",
        }),
      );

      await expect(
        accountTokenRepository.create(createData),
      ).rejects.toBeInstanceOf(AccountTokenRepositoryError);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.create.mockRejectedValue(new Error("Database error"));

      await expect(
        accountTokenRepository.create(createData),
      ).rejects.toBeInstanceOf(AccountTokenRepositoryError);
    });
  });

  describe("findById", () => {
    it("returns a token by its identifier", async () => {
      prismaMocks.findUnique.mockResolvedValue(accountToken);

      const result = await accountTokenRepository.findById(accountToken.id);

      expect(result).toEqual(accountToken);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { id: accountToken.id },
        select: accountTokenSelect,
      });
    });

    it("returns null when the token does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        accountTokenRepository.findById("unknown"),
      ).resolves.toBeNull();
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.findUnique.mockRejectedValue(new Error("Database error"));

      await expect(
        accountTokenRepository.findById(accountToken.id),
      ).rejects.toBeInstanceOf(AccountTokenRepositoryError);
    });
  });

  describe("findByTokenHash", () => {
    it("returns a token by its hash", async () => {
      prismaMocks.findUnique.mockResolvedValue(accountToken);

      const result = await accountTokenRepository.findByTokenHash(
        createData.tokenHash,
      );

      expect(result).toEqual(accountToken);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: createData.tokenHash },
        select: accountTokenSelect,
      });
    });

    it("returns null when the token hash does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        accountTokenRepository.findByTokenHash("unknown-hash"),
      ).resolves.toBeNull();
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.findUnique.mockRejectedValue(new Error("Database error"));

      await expect(
        accountTokenRepository.findByTokenHash(createData.tokenHash),
      ).rejects.toBeInstanceOf(AccountTokenRepositoryError);
    });
  });

  describe("consume", () => {
    const now = new Date("2026-12-13T08:30:00.000Z");

    it("consumes an unused and unexpired token", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 1 });

      const result = await accountTokenRepository.consume(accountToken.id, now);

      expect(result).toBe(1);
      expect(prismaMocks.updateMany).toHaveBeenCalledWith({
        where: {
          id: accountToken.id,
          usedAt: null,
          expiresAt: {
            gt: now,
          },
        },
        data: {
          usedAt: now,
        },
      });
    });

    it("returns zero when no eligible token exists", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        accountTokenRepository.consume(accountToken.id, now),
      ).resolves.toBe(0);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.updateMany.mockRejectedValue(new Error("Database error"));

      await expect(
        accountTokenRepository.consume(accountToken.id, now),
      ).rejects.toBeInstanceOf(AccountTokenRepositoryError);
    });
  });

  describe("deleteUnusedByUserIdAndType", () => {
    it("deletes only unused tokens belonging to the specified user and type", async () => {
      prismaMocks.deleteMany.mockResolvedValue({ count: 2 });

      const result = await accountTokenRepository.deleteUnusedByUserIdAndType(
        accountToken.userId,
        "PASSWORD_RESET",
      );

      expect(result).toBe(2);
      expect(prismaMocks.deleteMany).toHaveBeenCalledWith({
        where: {
          userId: accountToken.userId,
          type: "PASSWORD_RESET",
          usedAt: null,
        },
      });
    });

    it("returns zero when no unused tokens exist", async () => {
      prismaMocks.deleteMany.mockResolvedValue({ count: 0 });

      await expect(
        accountTokenRepository.deleteUnusedByUserIdAndType(
          accountToken.userId,
          "PASSWORD_RESET",
        ),
      ).resolves.toBe(0);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.deleteMany.mockRejectedValue(new Error("Database error"));

      await expect(
        accountTokenRepository.deleteUnusedByUserIdAndType(
          accountToken.userId,
          "PASSWORD_RESET",
        ),
      ).rejects.toBeInstanceOf(AccountTokenRepositoryError);
    });
  });

  describe("deleteExpired", () => {
    const now = new Date("2026-12-13T09:00:00.000Z");

    it("deletes tokens whose expiration date has been reached", async () => {
      prismaMocks.deleteMany.mockResolvedValue({ count: 3 });

      const result = await accountTokenRepository.deleteExpired(now);

      expect(result).toBe(3);
      expect(prismaMocks.deleteMany).toHaveBeenCalledWith({
        where: {
          expiresAt: {
            lte: now,
          },
        },
      });
    });

    it("returns zero when no expired tokens exist", async () => {
      prismaMocks.deleteMany.mockResolvedValue({ count: 0 });

      await expect(accountTokenRepository.deleteExpired(now)).resolves.toBe(0);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.deleteMany.mockRejectedValue(new Error("Database error"));

      await expect(
        accountTokenRepository.deleteExpired(now),
      ).rejects.toBeInstanceOf(AccountTokenRepositoryError);
    });
  });

  describe("createAccountTokenRepository", () => {
    it("uses the injected transaction client", async () => {
      const transactionMocks = {
        findUnique: vi.fn().mockResolvedValue(accountToken),
        create: vi.fn(),
        updateMany: vi.fn(),
        deleteMany: vi.fn(),
      };

      const transactionClient = {
        accountToken: transactionMocks,
      } as unknown as PrismaClientOrTransaction;

      const repository = createAccountTokenRepository(transactionClient);

      const result = await repository.findById(accountToken.id);

      expect(result).toEqual(accountToken);
      expect(transactionMocks.findUnique).toHaveBeenCalledWith({
        where: { id: accountToken.id },
        select: accountTokenSelect,
      });

      expect(prismaMocks.findUnique).not.toHaveBeenCalled();
    });
  });
});
