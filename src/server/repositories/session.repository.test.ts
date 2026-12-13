import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    session: prismaMocks,
  },
}));

import { Prisma } from "../../../generated/prisma/client";

import {
  createSessionRepository,
  sessionRepository,
  type SessionRecord,
} from "./session.repository";

import type { PrismaClientOrTransaction } from "./repository.types";

import {
  SessionNotFoundError,
  SessionRepositoryError,
} from "./session.repository.errors";

const session: SessionRecord = {
  id: "session-123",
  userId: "user-123",
  createdAt: new Date("2026-12-13T08:00:00.000Z"),
  lastActivityAt: new Date("2026-12-13T08:00:00.000Z"),
  expiresAt: new Date("2026-12-20T08:00:00.000Z"),
  revokedAt: null,
};

const sessionSelect = {
  id: true,
  userId: true,
  createdAt: true,
  lastActivityAt: true,
  expiresAt: true,
  revokedAt: true,
};

const createData = {
  userId: session.userId,
  tokenHash: "session-token-hash",
  expiresAt: session.expiresAt,
};

function prismaError(
  code: "P2002" | "P2025",
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Prisma test error", {
    code,
    clientVersion: "7.10.1",
  });
}

describe("sessionRepository", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("create", () => {
    it("creates a session without exposing its token hash", async () => {
      prismaMocks.create.mockResolvedValue(session);

      const result = await sessionRepository.create(createData);

      expect(result).toEqual(session);
      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: createData,
        select: sessionSelect,
      });
    });

    it("wraps duplicate token hash errors", async () => {
      prismaMocks.create.mockRejectedValue(prismaError("P2002"));

      await expect(sessionRepository.create(createData)).rejects.toBeInstanceOf(
        SessionRepositoryError,
      );
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.create.mockRejectedValue(new Error("Database error"));

      await expect(sessionRepository.create(createData)).rejects.toBeInstanceOf(
        SessionRepositoryError,
      );
    });
  });

  describe("findById", () => {
    it("returns a session by its identifier", async () => {
      prismaMocks.findUnique.mockResolvedValue(session);

      const result = await sessionRepository.findById(session.id);

      expect(result).toEqual(session);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { id: session.id },
        select: sessionSelect,
      });
    });

    it("returns null when the session does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(sessionRepository.findById("unknown")).resolves.toBeNull();
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.findUnique.mockRejectedValue(new Error("Database error"));

      await expect(
        sessionRepository.findById(session.id),
      ).rejects.toBeInstanceOf(SessionRepositoryError);
    });
  });

  describe("findByTokenHash", () => {
    it("returns a session by its token hash", async () => {
      prismaMocks.findUnique.mockResolvedValue(session);

      const result = await sessionRepository.findByTokenHash(
        createData.tokenHash,
      );

      expect(result).toEqual(session);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: createData.tokenHash },
        select: sessionSelect,
      });
    });

    it("returns null when the token hash does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        sessionRepository.findByTokenHash("unknown-hash"),
      ).resolves.toBeNull();
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.findUnique.mockRejectedValue(new Error("Database error"));

      await expect(
        sessionRepository.findByTokenHash(createData.tokenHash),
      ).rejects.toBeInstanceOf(SessionRepositoryError);
    });
  });

  describe("updateLastActivity", () => {
    const lastActivityAt = new Date("2026-12-13T09:00:00.000Z");

    it("updates the last activity date", async () => {
      const updatedSession = {
        ...session,
        lastActivityAt,
      };

      prismaMocks.update.mockResolvedValue(updatedSession);

      const result = await sessionRepository.updateLastActivity(
        session.id,
        lastActivityAt,
      );

      expect(result).toEqual(updatedSession);
      expect(prismaMocks.update).toHaveBeenCalledWith({
        where: { id: session.id },
        data: { lastActivityAt },
        select: sessionSelect,
      });
    });

    it("translates missing session errors", async () => {
      prismaMocks.update.mockRejectedValue(prismaError("P2025"));

      await expect(
        sessionRepository.updateLastActivity("unknown", lastActivityAt),
      ).rejects.toBeInstanceOf(SessionNotFoundError);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.update.mockRejectedValue(new Error("Database error"));

      await expect(
        sessionRepository.updateLastActivity(session.id, lastActivityAt),
      ).rejects.toBeInstanceOf(SessionRepositoryError);
    });
  });

  describe("revoke", () => {
    const revokedAt = new Date("2026-12-13T10:00:00.000Z");

    it("revokes a session that has not already been revoked", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 1 });

      const result = await sessionRepository.revoke(session.id, revokedAt);

      expect(result).toBe(1);
      expect(prismaMocks.updateMany).toHaveBeenCalledWith({
        where: {
          id: session.id,
          revokedAt: null,
        },
        data: { revokedAt },
      });
    });

    it("returns zero when no eligible session exists", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        sessionRepository.revoke(session.id, revokedAt),
      ).resolves.toBe(0);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.updateMany.mockRejectedValue(new Error("Database error"));

      await expect(
        sessionRepository.revoke(session.id, revokedAt),
      ).rejects.toBeInstanceOf(SessionRepositoryError);
    });
  });

  describe("revokeManyByUserId", () => {
    const revokedAt = new Date("2026-12-13T10:00:00.000Z");

    it("revokes all non-revoked sessions belonging to the user", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 3 });

      const result = await sessionRepository.revokeManyByUserId(
        session.userId,
        revokedAt,
      );

      expect(result).toBe(3);
      expect(prismaMocks.updateMany).toHaveBeenCalledWith({
        where: {
          userId: session.userId,
          revokedAt: null,
        },
        data: { revokedAt },
      });
    });

    it("returns zero when the user has no eligible sessions", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        sessionRepository.revokeManyByUserId(session.userId, revokedAt),
      ).resolves.toBe(0);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.updateMany.mockRejectedValue(new Error("Database error"));

      await expect(
        sessionRepository.revokeManyByUserId(session.userId, revokedAt),
      ).rejects.toBeInstanceOf(SessionRepositoryError);
    });
  });

  describe("deleteExpired", () => {
    const now = new Date("2026-12-20T08:00:00.000Z");

    it("deletes sessions whose expiration date has been reached", async () => {
      prismaMocks.deleteMany.mockResolvedValue({ count: 4 });

      const result = await sessionRepository.deleteExpired(now);

      expect(result).toBe(4);
      expect(prismaMocks.deleteMany).toHaveBeenCalledWith({
        where: {
          expiresAt: {
            lte: now,
          },
        },
      });
    });

    it("returns zero when no expired sessions exist", async () => {
      prismaMocks.deleteMany.mockResolvedValue({ count: 0 });

      await expect(sessionRepository.deleteExpired(now)).resolves.toBe(0);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.deleteMany.mockRejectedValue(new Error("Database error"));

      await expect(sessionRepository.deleteExpired(now)).rejects.toBeInstanceOf(
        SessionRepositoryError,
      );
    });
  });

  describe("createSessionRepository", () => {
    it("uses the injected transaction client", async () => {
      const transactionMocks = {
        findUnique: vi.fn().mockResolvedValue(session),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        deleteMany: vi.fn(),
      };

      const transactionClient = {
        session: transactionMocks,
      } as unknown as PrismaClientOrTransaction;

      const repository = createSessionRepository(transactionClient);

      const result = await repository.findById(session.id);

      expect(result).toEqual(session);
      expect(transactionMocks.findUnique).toHaveBeenCalledWith({
        where: { id: session.id },
        select: sessionSelect,
      });

      expect(prismaMocks.findUnique).not.toHaveBeenCalled();
    });
  });
});
