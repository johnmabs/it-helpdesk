import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    comment: prismaMocks,
  },
}));

import { Prisma } from "../../../generated/prisma/client";

import {
  commentRepository,
  createCommentRepository,
  type CommentDetailRecord,
} from "./comment.repository";
import type { PrismaClientOrTransaction } from "./repository.types";
import {
  CommentNotFoundError,
  CommentRepositoryError,
} from "./comment.repository.errors";

const comment: CommentDetailRecord = {
  id: "comment-123",
  ticketId: "ticket-123",
  authorId: "user-123",
  content: "Le problème est résolu.",
  author: {
    id: "user-123",
    fullName: "Jean Dupont",
  },
  createdAt: new Date("2026-12-01T08:00:00.000Z"),
  updatedAt: new Date("2026-12-01T08:00:00.000Z"),
};

function prismaError(code: "P2025"): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Prisma test error", {
    code,
    clientVersion: "7.10.1",
  });
}

describe("commentRepository", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("findById", () => {
    it("returns a comment with its author", async () => {
      prismaMocks.findUnique.mockResolvedValue(comment);

      const result = await commentRepository.findById("comment-123");

      expect(result).toEqual(comment);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { id: "comment-123" },
        select: expect.objectContaining({
          id: true,
          ticketId: true,
          authorId: true,
          content: true,
          author: {
            select: {
              id: true,
              fullName: true,
            },
          },
          createdAt: true,
          updatedAt: true,
        }),
      });
    });

    it("returns null when the comment does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(commentRepository.findById("unknown")).resolves.toBeNull();
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.findUnique.mockRejectedValue(new Error("Database error"));

      await expect(
        commentRepository.findById("comment-123"),
      ).rejects.toBeInstanceOf(CommentRepositoryError);
    });
  });

  describe("findManyByTicketId", () => {
    it("returns comments sorted chronologically", async () => {
      prismaMocks.findMany.mockResolvedValue([comment]);

      const result = await commentRepository.findManyByTicketId("ticket-123");

      expect(result).toEqual([comment]);
      expect(prismaMocks.findMany).toHaveBeenCalledWith({
        where: { ticketId: "ticket-123" },
        orderBy: { createdAt: "asc" },
        select: expect.any(Object),
      });
    });

    it("returns an empty array when the ticket has no comments", async () => {
      prismaMocks.findMany.mockResolvedValue([]);

      await expect(
        commentRepository.findManyByTicketId("ticket-123"),
      ).resolves.toEqual([]);
    });
  });

  describe("create", () => {
    it("creates a comment with the supplied data", async () => {
      prismaMocks.create.mockResolvedValue(comment);

      const result = await commentRepository.create({
        ticketId: "ticket-123",
        authorId: "user-123",
        content: "Le problème est résolu.",
      });

      expect(result).toEqual(comment);
      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: {
          ticketId: "ticket-123",
          authorId: "user-123",
          content: "Le problème est résolu.",
        },
        select: expect.any(Object),
      });
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.create.mockRejectedValue(new Error("Database error"));

      await expect(
        commentRepository.create({
          ticketId: "ticket-123",
          authorId: "user-123",
          content: "Un commentaire",
        }),
      ).rejects.toBeInstanceOf(CommentRepositoryError);
    });
  });

  describe("updateContent", () => {
    it("updates only the comment content", async () => {
      const updatedComment = {
        ...comment,
        content: "Nouvelle réponse.",
      };

      prismaMocks.update.mockResolvedValue(updatedComment);

      const result = await commentRepository.updateContent(
        "comment-123",
        "Nouvelle réponse.",
      );

      expect(result).toEqual(updatedComment);
      expect(prismaMocks.update).toHaveBeenCalledWith({
        where: { id: "comment-123" },
        data: { content: "Nouvelle réponse." },
        select: expect.any(Object),
      });
    });

    it("translates missing comment errors", async () => {
      prismaMocks.update.mockRejectedValue(prismaError("P2025"));

      await expect(
        commentRepository.updateContent("unknown", "Nouveau contenu"),
      ).rejects.toBeInstanceOf(CommentNotFoundError);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.update.mockRejectedValue(new Error("Database error"));

      await expect(
        commentRepository.updateContent("comment-123", "Nouveau contenu"),
      ).rejects.toBeInstanceOf(CommentRepositoryError);
    });
  });

  describe("delete", () => {
    it("deletes a comment by its identifier", async () => {
      prismaMocks.delete.mockResolvedValue(comment);

      await expect(
        commentRepository.delete("comment-123"),
      ).resolves.toBeUndefined();

      expect(prismaMocks.delete).toHaveBeenCalledWith({
        where: { id: "comment-123" },
      });
    });

    it("translates missing comment errors", async () => {
      prismaMocks.delete.mockRejectedValue(prismaError("P2025"));

      await expect(commentRepository.delete("unknown")).rejects.toBeInstanceOf(
        CommentNotFoundError,
      );
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.delete.mockRejectedValue(new Error("Database error"));

      await expect(
        commentRepository.delete("comment-123"),
      ).rejects.toBeInstanceOf(CommentRepositoryError);
    });
  });

  describe("createCommentRepository", () => {
    it("uses the injected transaction client", async () => {
      const transactionMocks = {
        findUnique: vi.fn().mockResolvedValue(comment),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      };

      const transactionClient = {
        comment: transactionMocks,
      } as unknown as PrismaClientOrTransaction;

      const repository = createCommentRepository(transactionClient);

      const result = await repository.findById("comment-123");

      expect(result).toEqual(comment);
      expect(transactionMocks.findUnique).toHaveBeenCalledWith({
        where: { id: "comment-123" },
        select: expect.any(Object),
      });

      expect(prismaMocks.findUnique).not.toHaveBeenCalled();
    });
  });
});
