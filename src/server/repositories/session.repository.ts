import "server-only";

import { Prisma } from "../../../generated/prisma/client";

import { prisma } from "@/lib/db/prisma";

import type { PrismaClientOrTransaction } from "./repository.types";

import {
  SessionNotFoundError,
  SessionRepositoryError,
} from "./session.repository.errors";

export type SessionRecord = {
  id: string;
  userId: string;
  createdAt: Date;
  lastActivityAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
};

export type CreateSessionData = {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
};

const sessionSelect = {
  id: true,
  userId: true,
  createdAt: true,
  lastActivityAt: true,
  expiresAt: true,
  revokedAt: true,
} satisfies Prisma.SessionSelect;

function mapPersistenceError(
  error: unknown,
  operation: "read" | "create" | "update" | "delete",
): never {
  if (
    error instanceof SessionNotFoundError ||
    error instanceof SessionRepositoryError
  ) {
    throw error;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025" && operation === "update") {
      throw new SessionNotFoundError();
    }
  }

  throw new SessionRepositoryError("A session persistence operation failed.", {
    cause: error,
  });
}

export function createSessionRepository(
  db: PrismaClientOrTransaction = prisma,
) {
  return {
    async create(data: CreateSessionData): Promise<SessionRecord> {
      try {
        return await db.session.create({
          data: {
            userId: data.userId,
            tokenHash: data.tokenHash,
            expiresAt: data.expiresAt,
          },
          select: sessionSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "create");
      }
    },

    async findById(id: string): Promise<SessionRecord | null> {
      try {
        return await db.session.findUnique({
          where: { id },
          select: sessionSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "read");
      }
    },

    async findByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
      try {
        return await db.session.findUnique({
          where: { tokenHash },
          select: sessionSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "read");
      }
    },

    async updateLastActivity(
      id: string,
      lastActivityAt: Date,
    ): Promise<SessionRecord> {
      try {
        return await db.session.update({
          where: { id },
          data: { lastActivityAt },
          select: sessionSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "update");
      }
    },

    async revoke(id: string, revokedAt: Date): Promise<number> {
      try {
        const result = await db.session.updateMany({
          where: {
            id,
            revokedAt: null,
          },
          data: { revokedAt },
        });

        return result.count;
      } catch (error) {
        mapPersistenceError(error, "update");
      }
    },

    async revokeManyByUserId(userId: string, revokedAt: Date): Promise<number> {
      try {
        const result = await db.session.updateMany({
          where: {
            userId,
            revokedAt: null,
          },
          data: { revokedAt },
        });

        return result.count;
      } catch (error) {
        mapPersistenceError(error, "update");
      }
    },

    async deleteExpired(now: Date): Promise<number> {
      try {
        const result = await db.session.deleteMany({
          where: {
            expiresAt: {
              lte: now,
            },
          },
        });

        return result.count;
      } catch (error) {
        mapPersistenceError(error, "delete");
      }
    },
  };
}

export type SessionRepository = ReturnType<typeof createSessionRepository>;

export const sessionRepository = createSessionRepository();
