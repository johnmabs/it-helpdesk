import "server-only";

import {
  Prisma,
  type AccountTokenType,
} from "../../../generated/prisma/client";

import { prisma } from "@/lib/db/prisma";

import type { PrismaClientOrTransaction } from "./repository.types";

import { AccountTokenRepositoryError } from "./account-token.repository.errors";

export type AccountTokenRecord = {
  id: string;
  userId: string;
  type: AccountTokenType;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
};

export type CreateAccountTokenData = {
  userId: string;
  tokenHash: string;
  type: AccountTokenType;
  expiresAt: Date;
};

const accountTokenSelect = {
  id: true,
  userId: true,
  type: true,
  createdAt: true,
  expiresAt: true,
  usedAt: true,
} satisfies Prisma.AccountTokenSelect;

function mapPersistenceError(error: unknown): never {
  if (error instanceof AccountTokenRepositoryError) {
    throw error;
  }

  throw new AccountTokenRepositoryError(
    "An account token persistence operation failed.",
    { cause: error },
  );
}

export function createAccountTokenRepository(
  db: PrismaClientOrTransaction = prisma,
) {
  return {
    async create(data: CreateAccountTokenData): Promise<AccountTokenRecord> {
      try {
        return await db.accountToken.create({
          data: {
            userId: data.userId,
            tokenHash: data.tokenHash,
            type: data.type,
            expiresAt: data.expiresAt,
          },
          select: accountTokenSelect,
        });
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async findById(id: string): Promise<AccountTokenRecord | null> {
      try {
        return await db.accountToken.findUnique({
          where: { id },
          select: accountTokenSelect,
        });
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async findByTokenHash(
      tokenHash: string,
    ): Promise<AccountTokenRecord | null> {
      try {
        return await db.accountToken.findUnique({
          where: { tokenHash },
          select: accountTokenSelect,
        });
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async consume(id: string, now: Date): Promise<number> {
      try {
        const result = await db.accountToken.updateMany({
          where: {
            id,
            usedAt: null,
            expiresAt: {
              gt: now,
            },
          },
          data: {
            usedAt: now,
          },
        });

        return result.count;
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async deleteUnusedByUserIdAndType(
      userId: string,
      type: AccountTokenType,
    ): Promise<number> {
      try {
        const result = await db.accountToken.deleteMany({
          where: {
            userId,
            type,
            usedAt: null,
          },
        });

        return result.count;
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async deleteExpired(now: Date): Promise<number> {
      try {
        const result = await db.accountToken.deleteMany({
          where: {
            expiresAt: {
              lte: now,
            },
          },
        });

        return result.count;
      } catch (error) {
        mapPersistenceError(error);
      }
    },
  };
}

export type AccountTokenRepository = ReturnType<
  typeof createAccountTokenRepository
>;

export const accountTokenRepository = createAccountTokenRepository();
