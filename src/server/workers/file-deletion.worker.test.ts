import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createFileDeletionWorker,
  type FileDeletionJobRepository,
} from "./file-deletion.worker";

import type { FileDeletionJobRecord } from "@/server/repositories/file-deletion-job.repository";
import type { AttachmentStorageService } from "@/server/services/attachment-storage.service";
import type { FileDeletionRetryPolicy } from "./file-deletion-retry.policy";

const mocks = vi.hoisted(() => ({
  claimNext: vi.fn(),
  markAsCompleted: vi.fn(),
  scheduleRetry: vi.fn(),
  delete: vi.fn(),
  getNextAvailableAt: vi.fn(),
  createWorkerId: vi.fn(),
  createTimeoutSignal: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("node:crypto", () => ({
  randomUUID: mocks.createWorkerId,
}));

vi.mock("@/server/repositories/file-deletion-job.repository", () => ({
  createFileDeletionJobRepository: vi.fn(() => ({
    claimNext: mocks.claimNext,
    markAsCompleted: mocks.markAsCompleted,
    scheduleRetry: mocks.scheduleRetry,
  })),
}));

const job: FileDeletionJobRecord = {
  id: "job-123",
  storageKey: "attachments/ticket-123/capture.png",
  status: "PROCESSING",
  attempts: 2,
  availableAt: new Date("2026-12-02T08:00:00.000Z"),
  lockedAt: new Date("2026-12-02T08:00:00.000Z"),
  lockedBy: "worker-123",
  processedAt: null,
  lastError: null,
  createdAt: new Date("2026-12-02T07:00:00.000Z"),
  updatedAt: new Date("2026-12-02T08:00:00.000Z"),
};

const availableAt = new Date("2026-12-02T08:00:10.000Z");
const timeoutSignal = new AbortController().signal;

describe("fileDeletionWorker", () => {
  let jobRepository: FileDeletionJobRepository;
  let storageService: Pick<AttachmentStorageService, "delete">;
  let retryPolicy: FileDeletionRetryPolicy;

  beforeEach(() => {
    vi.resetAllMocks();

    mocks.createWorkerId.mockReturnValue("worker-123");
    mocks.createTimeoutSignal.mockReturnValue(timeoutSignal);
    mocks.claimNext.mockResolvedValue(job);
    mocks.markAsCompleted.mockResolvedValue(undefined);
    mocks.scheduleRetry.mockResolvedValue(undefined);
    mocks.delete.mockResolvedValue(undefined);
    mocks.getNextAvailableAt.mockReturnValue(availableAt);

    jobRepository = {
      claimNext: mocks.claimNext,
      markAsCompleted: mocks.markAsCompleted,
      scheduleRetry: mocks.scheduleRetry,
    };

    storageService = {
      delete: mocks.delete,
    };

    retryPolicy = {
      getNextAvailableAt: mocks.getNextAvailableAt,
    };
  });

  function createWorker() {
    return createFileDeletionWorker({
      jobRepository,
      storageService,
      retryPolicy,
      createTimeoutSignal: mocks.createTimeoutSignal,
    });
  }

  it("returns idle when no job is available", async () => {
    mocks.claimNext.mockResolvedValue(null);

    const worker = createWorker();

    await expect(worker.processNextJob()).resolves.toEqual({
      status: "idle",
    });

    expect(mocks.createWorkerId).toHaveBeenCalledOnce();
    expect(mocks.claimNext).toHaveBeenCalledWith("worker-123", 300_000);
    expect(mocks.delete).not.toHaveBeenCalled();
    expect(mocks.markAsCompleted).not.toHaveBeenCalled();
    expect(mocks.scheduleRetry).not.toHaveBeenCalled();
  });

  it("deletes the file and marks the job as completed", async () => {
    const worker = createWorker();

    await expect(worker.processNextJob()).resolves.toEqual({
      status: "completed",
      jobId: "job-123",
    });

    expect(mocks.claimNext).toHaveBeenCalledWith("worker-123", 300_000);
    expect(mocks.createTimeoutSignal).toHaveBeenCalledWith(240_000);
    expect(mocks.delete).toHaveBeenCalledWith(job.storageKey, {
      signal: timeoutSignal,
    });
    expect(mocks.markAsCompleted).toHaveBeenCalledWith(job.id, "worker-123");
    expect(mocks.scheduleRetry).not.toHaveBeenCalled();
  });

  it("schedules a retry when storage deletion fails", async () => {
    mocks.delete.mockRejectedValue(new Error("Storage unavailable"));

    const worker = createWorker();

    await expect(worker.processNextJob()).resolves.toEqual({
      status: "retry_scheduled",
      jobId: "job-123",
      availableAt,
      errorMessage: "Storage unavailable",
    });

    expect(mocks.getNextAvailableAt).toHaveBeenCalledWith(job.attempts);
    expect(mocks.scheduleRetry).toHaveBeenCalledWith(
      job.id,
      "worker-123",
      availableAt,
      "Storage unavailable",
    );
    expect(mocks.markAsCompleted).not.toHaveBeenCalled();
  });

  it("uses a fallback message for an unknown storage error", async () => {
    mocks.delete.mockRejectedValue("unexpected failure");

    const worker = createWorker();

    await expect(worker.processNextJob()).resolves.toMatchObject({
      status: "retry_scheduled",
      errorMessage: "unexpected failure",
    });
  });

  it("uses a fallback message for an empty error", async () => {
    mocks.delete.mockRejectedValue(new Error("   "));

    const worker = createWorker();

    await expect(worker.processNextJob()).resolves.toMatchObject({
      status: "retry_scheduled",
      errorMessage: "An unknown storage deletion error occurred.",
    });
  });

  it("propagates an error when marking a job as completed fails", async () => {
    mocks.markAsCompleted.mockRejectedValue(new Error("Database unavailable"));

    const worker = createWorker();

    await expect(worker.processNextJob()).rejects.toThrow(
      "Database unavailable",
    );

    expect(mocks.scheduleRetry).not.toHaveBeenCalled();
  });

  it("propagates an error when scheduling a retry fails", async () => {
    mocks.delete.mockRejectedValue(new Error("Storage unavailable"));
    mocks.scheduleRetry.mockRejectedValue(new Error("Database unavailable"));

    const worker = createWorker();

    await expect(worker.processNextJob()).rejects.toThrow(
      "Database unavailable",
    );

    expect(mocks.markAsCompleted).not.toHaveBeenCalled();
  });

  it("propagates an error when claiming a job fails", async () => {
    mocks.claimNext.mockRejectedValue(new Error("Database unavailable"));

    const worker = createWorker();

    await expect(worker.processNextJob()).rejects.toThrow(
      "Database unavailable",
    );

    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("generates a new worker identifier for every job reservation", async () => {
    mocks.createWorkerId
      .mockReturnValueOnce("worker-123")
      .mockReturnValueOnce("worker-456");

    const worker = createWorker();

    await worker.processNextJob();
    await worker.processNextJob();

    expect(mocks.claimNext).toHaveBeenNthCalledWith(1, "worker-123", 300_000);
    expect(mocks.claimNext).toHaveBeenNthCalledWith(2, "worker-456", 300_000);
  });
});
