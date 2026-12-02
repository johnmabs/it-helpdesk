import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  createMany: vi.fn(),
  updateMany: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    fileDeletionJob: prismaMocks,
    $queryRaw: prismaMocks.queryRaw,
  },
}));

import {
  createFileDeletionJobRepository,
  fileDeletionJobRepository,
  type FileDeletionJobRecord,
} from "./file-deletion-job.repository";

import {
  FileDeletionJobLockError,
  FileDeletionJobNotFoundError,
  FileDeletionJobRepositoryError,
} from "./file-deletion-job.repository.errors";

import type { PrismaClientOrTransaction } from "./repository.types";

const job: FileDeletionJobRecord = {
  id: "job-123",
  storageKey: "attachments/ticket-123/capture.png",
  status: "PROCESSING",
  attempts: 1,
  availableAt: new Date("2026-12-02T08:00:00.000Z"),
  lockedAt: new Date("2026-12-02T08:00:00.000Z"),
  lockedBy: "worker-123",
  processedAt: null,
  lastError: null,
  createdAt: new Date("2026-12-02T07:00:00.000Z"),
  updatedAt: new Date("2026-12-02T08:00:00.000Z"),
};

describe("fileDeletionJobRepository", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("findById", () => {
    it("returns a job by its identifier", async () => {
      prismaMocks.findUnique.mockResolvedValue(job);

      const result = await fileDeletionJobRepository.findById("job-123");

      expect(result).toEqual(job);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { id: "job-123" },
        select: expect.objectContaining({
          id: true,
          storageKey: true,
          status: true,
          attempts: true,
          lockedBy: true,
        }),
      });
    });

    it("returns null when the job does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        fileDeletionJobRepository.findById("unknown"),
      ).resolves.toBeNull();
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.findUnique.mockRejectedValue(new Error("Database error"));

      await expect(
        fileDeletionJobRepository.findById("job-123"),
      ).rejects.toBeInstanceOf(FileDeletionJobRepositoryError);
    });
  });

  describe("createMany", () => {
    it("creates jobs with unique non-empty storage keys", async () => {
      prismaMocks.createMany.mockResolvedValue({ count: 2 });

      const result = await fileDeletionJobRepository.createMany([
        "attachments/first.png",
        "",
        "attachments/second.png",
        "attachments/first.png",
        "   ",
      ]);

      expect(result).toBe(2);
      expect(prismaMocks.createMany).toHaveBeenCalledWith({
        data: [
          { storageKey: "attachments/first.png" },
          { storageKey: "attachments/second.png" },
        ],
      });
    });

    it("rejects an empty list", async () => {
      await expect(
        fileDeletionJobRepository.createMany([]),
      ).rejects.toBeInstanceOf(FileDeletionJobRepositoryError);

      expect(prismaMocks.createMany).not.toHaveBeenCalled();
    });

    it("rejects a list containing only empty keys", async () => {
      await expect(
        fileDeletionJobRepository.createMany(["", "   "]),
      ).rejects.toBeInstanceOf(FileDeletionJobRepositoryError);

      expect(prismaMocks.createMany).not.toHaveBeenCalled();
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.createMany.mockRejectedValue(new Error("Database error"));

      await expect(
        fileDeletionJobRepository.createMany(["attachments/file.png"]),
      ).rejects.toBeInstanceOf(FileDeletionJobRepositoryError);
    });
  });

  describe("claimNext", () => {
    it("atomically claims and returns the next available job", async () => {
      prismaMocks.queryRaw.mockResolvedValue([job]);

      const result = await fileDeletionJobRepository.claimNext(
        "worker-123",
        30_000,
      );

      expect(result).toEqual(job);
      expect(prismaMocks.queryRaw).toHaveBeenCalledOnce();

      const [query, ...parameters] = prismaMocks.queryRaw.mock.calls[0] as [
        TemplateStringsArray,
        ...unknown[],
      ];

      const sql = query.join("?");

      expect(sql).toContain("FOR UPDATE SKIP LOCKED");
      expect(sql).toContain('UPDATE "FileDeletionJob"');
      expect(sql).toContain('"attempts" = job."attempts" + 1');
      expect(sql).toContain('"lockedBy" = ?');
      expect(sql).toContain("INTERVAL '1 millisecond'");
      expect(parameters).toContain("worker-123");
      expect(parameters).toContain(30_000);
    });

    it("returns null when no job is available", async () => {
      prismaMocks.queryRaw.mockResolvedValue([]);

      await expect(
        fileDeletionJobRepository.claimNext("worker-123", 30_000),
      ).resolves.toBeNull();
    });

    it("rejects an empty worker identifier", async () => {
      await expect(
        fileDeletionJobRepository.claimNext("   ", 30_000),
      ).rejects.toBeInstanceOf(FileDeletionJobRepositoryError);

      expect(prismaMocks.queryRaw).not.toHaveBeenCalled();
    });

    it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
      "rejects an invalid lock duration: %s",
      async (lockDurationMs) => {
        await expect(
          fileDeletionJobRepository.claimNext("worker-123", lockDurationMs),
        ).rejects.toBeInstanceOf(FileDeletionJobRepositoryError);

        expect(prismaMocks.queryRaw).not.toHaveBeenCalled();
      },
    );

    it("wraps unexpected SQL errors", async () => {
      prismaMocks.queryRaw.mockRejectedValue(new Error("Database error"));

      await expect(
        fileDeletionJobRepository.claimNext("worker-123", 30_000),
      ).rejects.toBeInstanceOf(FileDeletionJobRepositoryError);
    });
  });

  describe("markAsCompleted", () => {
    it("marks a job as completed when the worker owns the lock", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        fileDeletionJobRepository.markAsCompleted("job-123", "worker-123"),
      ).resolves.toBeUndefined();

      expect(prismaMocks.updateMany).toHaveBeenCalledWith({
        where: {
          id: "job-123",
          status: "PROCESSING",
          lockedBy: "worker-123",
        },
        data: expect.objectContaining({
          status: "COMPLETED",
          lockedAt: null,
          lockedBy: null,
          lastError: null,
          processedAt: expect.any(Date),
        }),
      });
    });

    it("throws when the job does not exist", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 0 });
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        fileDeletionJobRepository.markAsCompleted("unknown", "worker-123"),
      ).rejects.toBeInstanceOf(FileDeletionJobNotFoundError);
    });

    it("throws when the worker does not own the lock", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 0 });
      prismaMocks.findUnique.mockResolvedValue({ id: "job-123" });

      await expect(
        fileDeletionJobRepository.markAsCompleted("job-123", "another-worker"),
      ).rejects.toBeInstanceOf(FileDeletionJobLockError);
    });
  });

  describe("scheduleRetry", () => {
    const availableAt = new Date("2026-12-02T08:05:00.000Z");

    it("reschedules a job when the worker owns the lock", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        fileDeletionJobRepository.scheduleRetry(
          "job-123",
          "worker-123",
          availableAt,
          "Storage temporarily unavailable",
        ),
      ).resolves.toBeUndefined();

      expect(prismaMocks.updateMany).toHaveBeenCalledWith({
        where: {
          id: "job-123",
          status: "PROCESSING",
          lockedBy: "worker-123",
        },
        data: {
          status: "PENDING",
          availableAt,
          lockedAt: null,
          lockedBy: null,
          lastError: "Storage temporarily unavailable",
        },
      });
    });

    it("rejects an invalid retry date", async () => {
      await expect(
        fileDeletionJobRepository.scheduleRetry(
          "job-123",
          "worker-123",
          new Date(Number.NaN),
          "Storage error",
        ),
      ).rejects.toBeInstanceOf(FileDeletionJobRepositoryError);

      expect(prismaMocks.updateMany).not.toHaveBeenCalled();
    });

    it("throws when the job does not exist", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 0 });
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        fileDeletionJobRepository.scheduleRetry(
          "unknown",
          "worker-123",
          availableAt,
          "Storage error",
        ),
      ).rejects.toBeInstanceOf(FileDeletionJobNotFoundError);
    });

    it("throws when the worker does not own the lock", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 0 });
      prismaMocks.findUnique.mockResolvedValue({ id: "job-123" });

      await expect(
        fileDeletionJobRepository.scheduleRetry(
          "job-123",
          "another-worker",
          availableAt,
          "Storage error",
        ),
      ).rejects.toBeInstanceOf(FileDeletionJobLockError);
    });
  });

  describe("transaction client injection", () => {
    it("uses the injected transaction client", async () => {
      const transactionMocks = {
        findUnique: vi.fn().mockResolvedValue(job),
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
        updateMany: vi.fn(),
        $queryRaw: vi.fn(),
      };

      const transactionClient = {
        fileDeletionJob: transactionMocks,
        $queryRaw: transactionMocks.$queryRaw,
      } as unknown as PrismaClientOrTransaction;

      const repository = createFileDeletionJobRepository(transactionClient);

      await repository.createMany(["attachments/file.png"]);

      expect(transactionMocks.createMany).toHaveBeenCalledOnce();
      expect(prismaMocks.createMany).not.toHaveBeenCalled();
    });
  });
});
