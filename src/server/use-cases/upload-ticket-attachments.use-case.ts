import "server-only";

import { randomUUID } from "node:crypto";

import type { UserRole } from "../../../generated/prisma/client";

import { createAttachmentRepository } from "@/server/repositories/attachment.repository";
import { createFileDeletionJobRepository } from "@/server/repositories/file-deletion-job.repository";
import { createTicketRepository } from "@/server/repositories/ticket.repository";
import type { PrismaClientOrTransaction } from "@/server/repositories/repository.types";

import type { AttachmentStorageService } from "@/server/services/attachment-storage.service";
import type { AttachmentValidationService } from "@/server/services/attachment-validation.service";

import {
  UploadTicketAttachmentsForbiddenError,
  UploadTicketAttachmentsTicketClosedError,
  UploadTicketAttachmentsTicketNotFoundError,
} from "./upload-ticket-attachments.errors";

const STORAGE_TIMEOUT_MS = 4 * 60 * 1_000;

type UploadTicketAttachmentsTransaction = <T>(
  callback: (tx: PrismaClientOrTransaction) => Promise<T>,
) => Promise<T>;

type UploadTicketAttachmentsInput = {
  ticketId: string;
  actor: {
    id: string;
    role: UserRole;
  };
  files: File[];
};

type UploadTicketAttachmentsUseCaseOptions = {
  transaction: UploadTicketAttachmentsTransaction;
  validationService: AttachmentValidationService;
  storageService: AttachmentStorageService;
  createStorageKey?: () => string;
  createWriteSignal?: (timeoutMs: number) => AbortSignal;
};

async function assertUploadAllowed(
  tx: PrismaClientOrTransaction,
  input: UploadTicketAttachmentsInput,
): Promise<void> {
  const tickets = createTicketRepository(tx);
  const ticket = await tickets.findById(input.ticketId);

  if (!ticket) {
    throw new UploadTicketAttachmentsTicketNotFoundError(input.ticketId);
  }

  const isRequester =
    input.actor.role === "USER" && ticket.requesterId === input.actor.id;

  const canUpload =
    input.actor.role === "TECHNICIAN" ||
    input.actor.role === "ADMIN" ||
    isRequester;

  if (!canUpload) {
    throw new UploadTicketAttachmentsForbiddenError();
  }

  if (ticket.status === "CLOSED" || ticket.status === "CANCELLED") {
    throw new UploadTicketAttachmentsTicketClosedError();
  }
}

export function createUploadTicketAttachmentsUseCase({
  transaction,
  validationService,
  storageService,
  createStorageKey = randomUUID,
  createWriteSignal = AbortSignal.timeout,
}: UploadTicketAttachmentsUseCaseOptions) {
  return async function uploadTicketAttachments(
    input: UploadTicketAttachmentsInput,
  ) {
    await transaction((tx) => assertUploadAllowed(tx, input));

    const validatedFiles = await validationService.validateFiles(input.files);

    if (validatedFiles.length === 0) {
      return [];
    }

    const storageKeys: string[] = [];

    try {
      for (const file of validatedFiles) {
        const storageKey = createStorageKey();

        // Include the key before writing so a partially written file
        // is also scheduled for deletion if the storage operation fails.
        storageKeys.push(storageKey);

        const content = new Uint8Array(await file.file.arrayBuffer());

        await storageService.write(storageKey, content, {
          contentType: file.mimeType,
          signal: createWriteSignal(STORAGE_TIMEOUT_MS),
        });
      }

      return await transaction(async (tx) => {
        await assertUploadAllowed(tx, input);

        const attachments = createAttachmentRepository(tx);

        return Promise.all(
          validatedFiles.map((file, index) =>
            attachments.create({
              ticketId: input.ticketId,
              commentId: null,
              uploadedById: input.actor.id,
              originalName: file.originalName,
              storageKey: storageKeys[index]!,
              mimeType: file.mimeType,
              size: file.size,
            }),
          ),
        );
      });
    } catch (error) {
      try {
        await transaction((tx) =>
          createFileDeletionJobRepository(tx).createMany(storageKeys),
        );
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          "Attachment upload failed and cleanup could not be scheduled.",
        );
      }

      throw error;
    }
  };
}
