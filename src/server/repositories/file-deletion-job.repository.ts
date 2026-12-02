import "server-only";

import { Prisma } from "../../../generated/prisma/client";

import { prisma } from "@/lib/db/prisma";

import type { PrismaClientOrTransaction } from "./repository.types";

import {
  FileDeletionJobLockError,
  FileDeletionJobNotFoundError,
  FileDeletionJobRepositoryError,
} from "./file-deletion-job.repository.errors";

export type CreateFileDeletionJobsResult = {
  count: number;
};

const fileDeletionJobSelect = {
  id: true,
  storageKey: true,
  status: true,
  attempts: true,
  availableAt: true,
  lockedAt: true,
  lockedBy: true,
  processedAt: true,
  lastError: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.FileDeletionJobSelect;

export type FileDeletionJobRecord = Prisma.FileDeletionJobGetPayload<{
  select: typeof fileDeletionJobSelect;
}>;

function mapPersistenceError(error: unknown): never {
  if (
    error instanceof FileDeletionJobNotFoundError ||
    error instanceof FileDeletionJobLockError ||
    error instanceof FileDeletionJobRepositoryError
  ) {
    throw error;
  }

  throw new FileDeletionJobRepositoryError(
    "A file deletion job persistence operation failed.",
    { cause: error },
  );
}

function normalizeStorageKeys(storageKeys: string[]): string[] {
  const uniqueKeys = new Set<string>();

  for (const storageKey of storageKeys) {
    if (storageKey.trim().length > 0) {
      uniqueKeys.add(storageKey);
    }
  }

  if (uniqueKeys.size === 0) {
    throw new FileDeletionJobRepositoryError(
      "At least one non-empty storage key is required.",
    );
  }

  return [...uniqueKeys];
}

export function createFileDeletionJobRepository(
  client: PrismaClientOrTransaction = prisma,
) {
  return {
    async findById(id: string): Promise<FileDeletionJobRecord | null> {
      try {
        return await client.fileDeletionJob.findUnique({
          where: { id },
          select: fileDeletionJobSelect,
        });
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async createMany(storageKeys: string[]): Promise<number> {
      try {
        const uniqueKeys = normalizeStorageKeys(storageKeys);

        const result = await client.fileDeletionJob.createMany({
          data: uniqueKeys.map((storageKey) => ({
            storageKey,
          })),
        });

        return result.count;
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async claimNext(
      workerId: string,
      lockDurationMs: number,
    ): Promise<FileDeletionJobRecord | null> {
      try {
        if (workerId.trim().length === 0) {
          throw new FileDeletionJobRepositoryError(
            "A non-empty worker identifier is required.",
          );
        }

        if (!Number.isSafeInteger(lockDurationMs) || lockDurationMs <= 0) {
          throw new FileDeletionJobRepositoryError(
            "The lock duration must be a positive safe integer.",
          );
        }

        const jobs = await client.$queryRaw<FileDeletionJobRecord[]>`
          WITH candidate AS (
            SELECT "id"
            FROM "FileDeletionJob"
            WHERE
              (
                "status" = 'PENDING'
                AND "availableAt" <= NOW()
              )
              OR
              (
                "status" = 'PROCESSING'
                AND (
                  "lockedAt" IS NULL
                  OR "lockedAt" <= NOW() - (${lockDurationMs} * INTERVAL '1 millisecond')
                )
              )
            ORDER BY "availableAt" ASC, "createdAt" ASC
            LIMIT 1
            FOR UPDATE SKIP LOCKED
          )
          UPDATE "FileDeletionJob" AS job
          SET
            "status" = 'PROCESSING',
            "attempts" = job."attempts" + 1,
            "lockedAt" = NOW(),
            "lockedBy" = ${workerId},
            "updatedAt" = NOW()
          FROM candidate
          WHERE job."id" = candidate."id"
          RETURNING
            job."id",
            job."storageKey",
            job."status",
            job."attempts",
            job."availableAt",
            job."lockedAt",
            job."lockedBy",
            job."processedAt",
            job."lastError",
            job."createdAt",
            job."updatedAt"
        `;

        return jobs[0] ?? null;
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async markAsCompleted(id: string, workerId: string): Promise<void> {
      try {
        const result = await client.fileDeletionJob.updateMany({
          where: {
            id,
            status: "PROCESSING",
            lockedBy: workerId,
          },
          data: {
            status: "COMPLETED",
            processedAt: new Date(),
            lockedAt: null,
            lockedBy: null,
            lastError: null,
          },
        });

        if (result.count === 1) {
          return;
        }

        const existing = await client.fileDeletionJob.findUnique({
          where: { id },
          select: { id: true },
        });

        if (!existing) {
          throw new FileDeletionJobNotFoundError(id);
        }

        throw new FileDeletionJobLockError(id, workerId);
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async scheduleRetry(
      id: string,
      workerId: string,
      availableAt: Date,
      errorMessage: string,
    ): Promise<void> {
      try {
        if (Number.isNaN(availableAt.getTime())) {
          throw new FileDeletionJobRepositoryError(
            "A valid retry date is required.",
          );
        }

        const result = await client.fileDeletionJob.updateMany({
          where: {
            id,
            status: "PROCESSING",
            lockedBy: workerId,
          },
          data: {
            status: "PENDING",
            availableAt,
            lockedAt: null,
            lockedBy: null,
            lastError: errorMessage,
          },
        });

        if (result.count === 1) {
          return;
        }

        const existing = await client.fileDeletionJob.findUnique({
          where: { id },
          select: { id: true },
        });

        if (!existing) {
          throw new FileDeletionJobNotFoundError(id);
        }

        throw new FileDeletionJobLockError(id, workerId);
      } catch (error) {
        mapPersistenceError(error);
      }
    },
  };
}

export const fileDeletionJobRepository = createFileDeletionJobRepository();
