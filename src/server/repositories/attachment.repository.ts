import "server-only";

import { Prisma } from "../../../generated/prisma/client";

import { prisma } from "@/lib/db/prisma";

import type { PrismaClientOrTransaction } from "./repository.types";

import {
  AttachmentNotFoundError,
  AttachmentRepositoryError,
  AttachmentStorageKeyAlreadyExistsError,
} from "./attachment.repository.errors";

export type CreateAttachmentData = {
  ticketId: string;
  commentId?: string | null;
  uploadedById: string;
  originalName: string;
  storageKey: string;
  mimeType: string;
  size: number;
};

export type AttachManyToCommentData = {
  ids: string[];
  ticketId: string;
  commentId: string;
  uploadedById: string;
};

const attachmentSelect = {
  id: true,
  ticketId: true,
  commentId: true,
  uploadedById: true,
  originalName: true,
  storageKey: true,
  mimeType: true,
  size: true,
  createdAt: true,
} satisfies Prisma.AttachmentSelect;

export type AttachmentRecord = Prisma.AttachmentGetPayload<{
  select: typeof attachmentSelect;
}>;

function isStorageKeyUniqueViolation(
  error: Prisma.PrismaClientKnownRequestError,
): boolean {
  const target = error.meta?.target;

  if (typeof target === "string") {
    return target === "storageKey" || target === "Attachment_storageKey_key";
  }

  if (Array.isArray(target)) {
    return target.some(
      (item) =>
        typeof item === "string" &&
        (item === "storageKey" || item === "Attachment_storageKey_key"),
    );
  }

  return false;
}

function mapPersistenceError(
  error: unknown,
  operation: "read" | "create" | "update" | "delete",
  id?: string,
): never {
  if (
    error instanceof AttachmentNotFoundError ||
    error instanceof AttachmentStorageKeyAlreadyExistsError ||
    error instanceof AttachmentRepositoryError
  ) {
    throw error;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (
      error.code === "P2002" &&
      operation === "create" &&
      isStorageKeyUniqueViolation(error)
    ) {
      throw new AttachmentStorageKeyAlreadyExistsError();
    }

    if (error.code === "P2025" && operation === "delete") {
      throw new AttachmentNotFoundError(id ?? "unknown");
    }
  }

  throw new AttachmentRepositoryError(
    "An attachment persistence operation failed.",
    { cause: error },
  );
}

export function createAttachmentRepository(
  client: PrismaClientOrTransaction = prisma,
) {
  return {
    async findById(id: string): Promise<AttachmentRecord | null> {
      try {
        return await client.attachment.findUnique({
          where: { id },
          select: attachmentSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "read");
      }
    },

    async findManyByTicketId(ticketId: string): Promise<AttachmentRecord[]> {
      try {
        return await client.attachment.findMany({
          where: { ticketId },
          orderBy: { createdAt: "asc" },
          select: attachmentSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "read");
      }
    },

    async findManyByCommentId(commentId: string): Promise<AttachmentRecord[]> {
      try {
        return await client.attachment.findMany({
          where: { commentId },
          orderBy: { createdAt: "asc" },
          select: attachmentSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "read");
      }
    },

    async create(data: CreateAttachmentData): Promise<AttachmentRecord> {
      try {
        return await client.attachment.create({
          data: {
            ticketId: data.ticketId,
            commentId: data.commentId ?? null,
            uploadedById: data.uploadedById,
            originalName: data.originalName,
            storageKey: data.storageKey,
            mimeType: data.mimeType,
            size: data.size,
          },
          select: attachmentSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "create");
      }
    },

    async attachManyToComment(data: AttachManyToCommentData): Promise<number> {
      if (data.ids.length === 0) {
        return 0;
      }

      try {
        const result = await client.attachment.updateMany({
          where: {
            id: { in: data.ids },
            ticketId: data.ticketId,
            uploadedById: data.uploadedById,
            commentId: null,
          },
          data: {
            commentId: data.commentId,
          },
        });

        return result.count;
      } catch (error) {
        mapPersistenceError(error, "update");
      }
    },

    async delete(id: string): Promise<void> {
      try {
        await client.attachment.delete({
          where: { id },
        });
      } catch (error) {
        mapPersistenceError(error, "delete", id);
      }
    },

    async deleteManyByCommentId(commentId: string): Promise<number> {
      try {
        const result = await client.attachment.deleteMany({
          where: { commentId },
        });

        return result.count;
      } catch (error) {
        mapPersistenceError(error, "delete");
      }
    },
  };
}

export const attachmentRepository = createAttachmentRepository();
