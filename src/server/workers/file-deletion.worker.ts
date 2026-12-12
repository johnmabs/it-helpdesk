import "server-only";

import { randomUUID } from "node:crypto";

import {
  createFileDeletionJobRepository,
  type FileDeletionJobRecord,
} from "@/server/repositories/file-deletion-job.repository";
import type { AttachmentStorageService } from "@/server/services/attachment-storage.service";

import {
  fileDeletionRetryPolicy,
  type FileDeletionRetryPolicy,
} from "./file-deletion-retry.policy";

const LOCK_DURATION_MS = 5 * 60 * 1_000;
const STORAGE_TIMEOUT_MS = 4 * 60 * 1_000;

type FileDeletionJobRepository = Pick<
  ReturnType<typeof createFileDeletionJobRepository>,
  "claimNext" | "markAsCompleted" | "scheduleRetry"
>;

export type FileDeletionWorkerResult =
  | {
      status: "idle";
    }
  | {
      status: "completed";
      jobId: string;
    }
  | {
      status: "retry_scheduled";
      jobId: string;
      availableAt: Date;
      errorMessage: string;
    };

type FileDeletionWorkerOptions = {
  jobRepository?: FileDeletionJobRepository;
  storageService: Pick<AttachmentStorageService, "delete">;
  retryPolicy?: FileDeletionRetryPolicy;
  createWorkerId?: () => string;
  createTimeoutSignal?: (timeoutMs: number) => AbortSignal;
};

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  if (typeof error === "string" && error.trim().length > 0) {
    return error;
  }

  return "An unknown storage deletion error occurred.";
}

export function createFileDeletionWorker({
  jobRepository = createFileDeletionJobRepository(),
  storageService,
  retryPolicy = fileDeletionRetryPolicy,
  createWorkerId = randomUUID,
  createTimeoutSignal = AbortSignal.timeout,
}: FileDeletionWorkerOptions) {
  async function processClaimedJob(
    job: FileDeletionJobRecord,
    workerId: string,
  ): Promise<FileDeletionWorkerResult> {
    try {
      await storageService.delete(job.storageKey, {
        signal: createTimeoutSignal(STORAGE_TIMEOUT_MS),
      });
    } catch (error) {
      const errorMessage = getErrorMessage(error);
      const availableAt = retryPolicy.getNextAvailableAt(job.attempts);

      await jobRepository.scheduleRetry(
        job.id,
        workerId,
        availableAt,
        errorMessage,
      );

      return {
        status: "retry_scheduled",
        jobId: job.id,
        availableAt,
        errorMessage,
      };
    }

    await jobRepository.markAsCompleted(job.id, workerId);

    return {
      status: "completed",
      jobId: job.id,
    };
  }

  return {
    async processNextJob(): Promise<FileDeletionWorkerResult> {
      const workerId = createWorkerId();

      const job = await jobRepository.claimNext(workerId, LOCK_DURATION_MS);

      if (!job) {
        return { status: "idle" };
      }

      return processClaimedJob(job, workerId);
    },
  };
}

export type { FileDeletionJobRepository };
