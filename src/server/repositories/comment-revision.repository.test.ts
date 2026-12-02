import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  create: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    commentRevision: prismaMocks,
  },
}));

import {
  commentRevisionRepository,
  createCommentRevisionRepository,
  type CommentRevisionRecord,
} from "./comment-revision.repository";
import type { PrismaClientOrTransaction } from "./repository.types";
import { CommentRevisionRepositoryError } from "./comment-revision.repository.errors";

const revision: CommentRevisionRecord = {
  id: "revision-123",
  commentId: "comment-123",
  content: "Ancien contenu du commentaire.",
  createdAt: new Date("2026-12-01T08:00:00.000Z"),
};

describe("commentRevisionRepository", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("findManyByCommentId", () => {
    it("returns revisions sorted chronologically", async () => {
      prismaMocks.findMany.mockResolvedValue([revision]);

      const result =
        await commentRevisionRepository.findManyByCommentId("comment-123");

      expect(result).toEqual([revision]);
      expect(prismaMocks.findMany).toHaveBeenCalledWith({
        where: { commentId: "comment-123" },
        orderBy: { createdAt: "asc" },
        select: expect.objectContaining({
          id: true,
          commentId: true,
          content: true,
          createdAt: true,
        }),
      });
    });

    it("returns an empty array when no revisions exist", async () => {
      prismaMocks.findMany.mockResolvedValue([]);

      await expect(
        commentRevisionRepository.findManyByCommentId("comment-123"),
      ).resolves.toEqual([]);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.findMany.mockRejectedValue(new Error("Database error"));

      await expect(
        commentRevisionRepository.findManyByCommentId("comment-123"),
      ).rejects.toBeInstanceOf(CommentRevisionRepositoryError);
    });
  });

  describe("create", () => {
    it("creates a revision with the supplied data", async () => {
      prismaMocks.create.mockResolvedValue(revision);

      const result = await commentRevisionRepository.create({
        commentId: "comment-123",
        content: "Ancien contenu du commentaire.",
      });

      expect(result).toEqual(revision);
      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: {
          commentId: "comment-123",
          content: "Ancien contenu du commentaire.",
        },
        select: expect.any(Object),
      });
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.create.mockRejectedValue(new Error("Database error"));

      await expect(
        commentRevisionRepository.create({
          commentId: "comment-123",
          content: "Ancien contenu.",
        }),
      ).rejects.toBeInstanceOf(CommentRevisionRepositoryError);
    });
  });

  describe("deleteManyByCommentId", () => {
    it("deletes all revisions belonging to the comment", async () => {
      prismaMocks.deleteMany.mockResolvedValue({ count: 2 });

      const result =
        await commentRevisionRepository.deleteManyByCommentId("comment-123");

      expect(result).toBe(2);
      expect(prismaMocks.deleteMany).toHaveBeenCalledWith({
        where: { commentId: "comment-123" },
      });
    });

    it("returns zero when no revisions exist", async () => {
      prismaMocks.deleteMany.mockResolvedValue({ count: 0 });

      await expect(
        commentRevisionRepository.deleteManyByCommentId("comment-123"),
      ).resolves.toBe(0);
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.deleteMany.mockRejectedValue(new Error("Database error"));

      await expect(
        commentRevisionRepository.deleteManyByCommentId("comment-123"),
      ).rejects.toBeInstanceOf(CommentRevisionRepositoryError);
    });
  });

  describe("createCommentRevisionRepository", () => {
    it("uses the injected transaction client", async () => {
      const transactionMocks = {
        findMany: vi.fn().mockResolvedValue([revision]),
        create: vi.fn(),
        deleteMany: vi.fn(),
      };

      const transactionClient = {
        commentRevision: transactionMocks,
      } as unknown as PrismaClientOrTransaction;

      const repository = createCommentRevisionRepository(transactionClient);

      const result = await repository.findManyByCommentId("comment-123");

      expect(result).toEqual([revision]);
      expect(transactionMocks.findMany).toHaveBeenCalledWith({
        where: { commentId: "comment-123" },
        orderBy: { createdAt: "asc" },
        select: expect.any(Object),
      });

      expect(prismaMocks.findMany).not.toHaveBeenCalled();
    });
  });
});
