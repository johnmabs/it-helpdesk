import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  updateMany: vi.fn(),
  delete: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    attachment: prismaMocks,
  },
}));

import { Prisma } from "../../../generated/prisma/client";

import {
  attachmentRepository,
  createAttachmentRepository,
  type AttachmentRecord,
} from "./attachment.repository";
import type { PrismaClientOrTransaction } from "./repository.types";
import {
  AttachmentNotFoundError,
  AttachmentRepositoryError,
  AttachmentStorageKeyAlreadyExistsError,
} from "./attachment.repository.errors";

const attachment: AttachmentRecord = {
  id: "attachment-123",
  ticketId: "ticket-123",
  commentId: "comment-123",
  uploadedById: "user-123",
  originalName: "capture.png",
  storageKey: "attachments/ticket-123/capture.png",
  mimeType: "image/png",
  size: 1024,
  createdAt: new Date("2026-12-01T08:00:00.000Z"),
};

function prismaError(
  code: "P2002" | "P2025",
  target?: string | string[],
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Prisma test error", {
    code,
    clientVersion: "7.10.1",
    meta: target ? { target } : undefined,
  });
}

describe("attachmentRepository", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("findById", () => {
    it("returns an attachment by its identifier", async () => {
      prismaMocks.findUnique.mockResolvedValue(attachment);

      const result = await attachmentRepository.findById("attachment-123");

      expect(result).toEqual(attachment);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { id: "attachment-123" },
        select: expect.objectContaining({
          id: true,
          ticketId: true,
          commentId: true,
          uploadedById: true,
          originalName: true,
          storageKey: true,
          mimeType: true,
          size: true,
          createdAt: true,
        }),
      });
    });

    it("returns null when the attachment does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        attachmentRepository.findById("unknown"),
      ).resolves.toBeNull();
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.findUnique.mockRejectedValue(new Error("Database error"));

      await expect(
        attachmentRepository.findById("attachment-123"),
      ).rejects.toBeInstanceOf(AttachmentRepositoryError);
    });
  });

  describe("findManyByTicketId", () => {
    it("returns ticket attachments sorted chronologically", async () => {
      prismaMocks.findMany.mockResolvedValue([attachment]);

      const result =
        await attachmentRepository.findManyByTicketId("ticket-123");

      expect(result).toEqual([attachment]);
      expect(prismaMocks.findMany).toHaveBeenCalledWith({
        where: { ticketId: "ticket-123" },
        orderBy: { createdAt: "asc" },
        select: expect.any(Object),
      });
    });
  });

  describe("findManyByCommentId", () => {
    it("returns only attachments associated with the comment", async () => {
      prismaMocks.findMany.mockResolvedValue([attachment]);

      const result =
        await attachmentRepository.findManyByCommentId("comment-123");

      expect(result).toEqual([attachment]);
      expect(prismaMocks.findMany).toHaveBeenCalledWith({
        where: { commentId: "comment-123" },
        orderBy: { createdAt: "asc" },
        select: expect.any(Object),
      });
    });

    it("returns an empty array when the comment has no attachments", async () => {
      prismaMocks.findMany.mockResolvedValue([]);

      await expect(
        attachmentRepository.findManyByCommentId("comment-123"),
      ).resolves.toEqual([]);
    });
  });

  describe("create", () => {
    it("creates an attachment associated with a comment", async () => {
      prismaMocks.create.mockResolvedValue(attachment);

      const result = await attachmentRepository.create({
        ticketId: "ticket-123",
        commentId: "comment-123",
        uploadedById: "user-123",
        originalName: "capture.png",
        storageKey: "attachments/ticket-123/capture.png",
        mimeType: "image/png",
        size: 1024,
      });

      expect(result).toEqual(attachment);
      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: {
          ticketId: "ticket-123",
          commentId: "comment-123",
          uploadedById: "user-123",
          originalName: "capture.png",
          storageKey: "attachments/ticket-123/capture.png",
          mimeType: "image/png",
          size: 1024,
        },
        select: expect.any(Object),
      });
    });

    it("creates a ticket attachment without a comment", async () => {
      const ticketAttachment = {
        ...attachment,
        commentId: null,
      };

      prismaMocks.create.mockResolvedValue(ticketAttachment);

      await attachmentRepository.create({
        ticketId: "ticket-123",
        uploadedById: "user-123",
        originalName: "capture.png",
        storageKey: "attachments/ticket-123/capture.png",
        mimeType: "image/png",
        size: 1024,
      });

      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          ticketId: "ticket-123",
          commentId: null,
        }),
        select: expect.any(Object),
      });
    });

    it("translates duplicate storage key errors", async () => {
      prismaMocks.create.mockRejectedValue(
        prismaError("P2002", ["storageKey"]),
      );

      await expect(
        attachmentRepository.create({
          ticketId: "ticket-123",
          uploadedById: "user-123",
          originalName: "capture.png",
          storageKey: "duplicate-key",
          mimeType: "image/png",
          size: 1024,
        }),
      ).rejects.toBeInstanceOf(AttachmentStorageKeyAlreadyExistsError);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.create.mockRejectedValue(new Error("Database error"));

      await expect(
        attachmentRepository.create({
          ticketId: "ticket-123",
          uploadedById: "user-123",
          originalName: "capture.png",
          storageKey: "capture-key",
          mimeType: "image/png",
          size: 1024,
        }),
      ).rejects.toBeInstanceOf(AttachmentRepositoryError);
    });
  });

  describe("attachManyToComment", () => {
    const data = {
      ids: ["attachment-123", "attachment-456"],
      ticketId: "ticket-123",
      commentId: "comment-123",
      uploadedById: "user-123",
    };

    it("attaches eligible attachments to a comment", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 2 });

      const result = await attachmentRepository.attachManyToComment(data);

      expect(result).toBe(2);
      expect(prismaMocks.updateMany).toHaveBeenCalledWith({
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
    });

    it("returns zero when no attachments are supplied", async () => {
      await expect(
        attachmentRepository.attachManyToComment({
          ...data,
          ids: [],
        }),
      ).resolves.toBe(0);

      expect(prismaMocks.updateMany).not.toHaveBeenCalled();
    });

    it("returns the number of attachments actually attached", async () => {
      prismaMocks.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        attachmentRepository.attachManyToComment(data),
      ).resolves.toBe(1);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.updateMany.mockRejectedValue(new Error("Database error"));

      await expect(
        attachmentRepository.attachManyToComment(data),
      ).rejects.toBeInstanceOf(AttachmentRepositoryError);
    });
  });

  describe("delete", () => {
    it("deletes an attachment by its identifier", async () => {
      prismaMocks.delete.mockResolvedValue(attachment);

      await expect(
        attachmentRepository.delete("attachment-123"),
      ).resolves.toBeUndefined();

      expect(prismaMocks.delete).toHaveBeenCalledWith({
        where: { id: "attachment-123" },
      });
    });

    it("translates missing attachment errors", async () => {
      prismaMocks.delete.mockRejectedValue(prismaError("P2025"));

      await expect(
        attachmentRepository.delete("unknown"),
      ).rejects.toBeInstanceOf(AttachmentNotFoundError);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.delete.mockRejectedValue(new Error("Database error"));

      await expect(
        attachmentRepository.delete("attachment-123"),
      ).rejects.toBeInstanceOf(AttachmentRepositoryError);
    });
  });

  describe("deleteManyByCommentId", () => {
    it("deletes only attachments associated with the comment", async () => {
      prismaMocks.deleteMany.mockResolvedValue({ count: 2 });

      const result =
        await attachmentRepository.deleteManyByCommentId("comment-123");

      expect(result).toBe(2);
      expect(prismaMocks.deleteMany).toHaveBeenCalledWith({
        where: { commentId: "comment-123" },
      });
    });

    it("returns zero when no comment attachments exist", async () => {
      prismaMocks.deleteMany.mockResolvedValue({ count: 0 });

      await expect(
        attachmentRepository.deleteManyByCommentId("comment-123"),
      ).resolves.toBe(0);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.deleteMany.mockRejectedValue(new Error("Database error"));

      await expect(
        attachmentRepository.deleteManyByCommentId("comment-123"),
      ).rejects.toBeInstanceOf(AttachmentRepositoryError);
    });
  });

  describe("createAttachmentRepository", () => {
    it("uses the injected transaction client", async () => {
      const transactionMocks = {
        findUnique: vi.fn().mockResolvedValue(attachment),
        findMany: vi.fn(),
        create: vi.fn(),
        updateMany: vi.fn(),
        delete: vi.fn(),
        deleteMany: vi.fn(),
      };

      const transactionClient = {
        attachment: transactionMocks,
      } as unknown as PrismaClientOrTransaction;

      const repository = createAttachmentRepository(transactionClient);

      const result = await repository.findById("attachment-123");

      expect(result).toEqual(attachment);
      expect(transactionMocks.findUnique).toHaveBeenCalledWith({
        where: { id: "attachment-123" },
        select: expect.any(Object),
      });

      expect(prismaMocks.findUnique).not.toHaveBeenCalled();
    });
  });
});
