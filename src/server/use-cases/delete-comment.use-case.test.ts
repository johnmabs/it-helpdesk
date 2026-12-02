import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findById: vi.fn(),
  deleteComment: vi.fn(),
  findManyByCommentId: vi.fn(),
  deleteManyAttachments: vi.fn(),
  deleteManyRevisions: vi.fn(),
  createManyJobs: vi.fn(),
}));

vi.mock("@/server/repositories/comment.repository", () => ({
  createCommentRepository: vi.fn(() => ({
    findById: mocks.findById,
    delete: mocks.deleteComment,
  })),
}));

vi.mock("@/server/repositories/comment-revision.repository", () => ({
  createCommentRevisionRepository: vi.fn(() => ({
    deleteManyByCommentId: mocks.deleteManyRevisions,
  })),
}));

vi.mock("@/server/repositories/attachment.repository", () => ({
  createAttachmentRepository: vi.fn(() => ({
    findManyByCommentId: mocks.findManyByCommentId,
    deleteManyByCommentId: mocks.deleteManyAttachments,
  })),
}));

vi.mock("@/server/repositories/file-deletion-job.repository", () => ({
  createFileDeletionJobRepository: vi.fn(() => ({
    createMany: mocks.createManyJobs,
  })),
}));

import {
  CommentDeletionForbiddenError,
  DeleteCommentNotFoundError,
} from "./delete-comment.errors";
import { createDeleteCommentUseCase } from "./delete-comment.use-case";

const deleteComment = createDeleteCommentUseCase({
  transaction: mocks.transaction,
});

const comment = {
  id: "comment-1",
  ticketId: "ticket-1",
  authorId: "user-1",
  content: "A comment",
  author: {
    id: "user-1",
    fullName: "Test User",
  },
  createdAt: new Date(),
  updatedAt: new Date(),
};

const attachments = [
  { storageKey: "tickets/file-1.pdf" },
  { storageKey: "tickets/file-2.png" },
];

describe("deleteComment", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.transaction.mockImplementation(async (callback) =>
      callback({} as never),
    );

    mocks.findById.mockResolvedValue(comment);
    mocks.findManyByCommentId.mockResolvedValue(attachments);
    mocks.createManyJobs.mockResolvedValue(2);
    mocks.deleteManyAttachments.mockResolvedValue(2);
    mocks.deleteManyRevisions.mockResolvedValue(1);
    mocks.deleteComment.mockResolvedValue(undefined);
  });

  it("deletes a comment and schedules deletion of its attachments", async () => {
    await expect(
      deleteComment({
        commentId: comment.id,
        actor: { id: comment.authorId, role: "USER" },
      }),
    ).resolves.toBeUndefined();

    expect(mocks.createManyJobs).toHaveBeenCalledWith([
      "tickets/file-1.pdf",
      "tickets/file-2.png",
    ]);

    expect(mocks.deleteManyAttachments).toHaveBeenCalledWith(comment.id);
    expect(mocks.deleteManyRevisions).toHaveBeenCalledWith(comment.id);
    expect(mocks.deleteComment).toHaveBeenCalledWith(comment.id);

    expect(mocks.createManyJobs.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.deleteManyAttachments.mock.invocationCallOrder[0]!,
    );

    expect(
      mocks.deleteManyAttachments.mock.invocationCallOrder[0]!,
    ).toBeLessThan(mocks.deleteManyRevisions.mock.invocationCallOrder[0]!);

    expect(mocks.deleteManyRevisions.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.deleteComment.mock.invocationCallOrder[0]!,
    );
  });

  it("allows an administrator to delete another user's comment", async () => {
    await expect(
      deleteComment({
        commentId: comment.id,
        actor: { id: "admin-1", role: "ADMIN" },
      }),
    ).resolves.toBeUndefined();

    expect(mocks.deleteComment).toHaveBeenCalledWith(comment.id);
  });

  it("rejects deletion by a user who is neither the author nor an administrator", async () => {
    await expect(
      deleteComment({
        commentId: comment.id,
        actor: { id: "other-user", role: "TECHNICIAN" },
      }),
    ).rejects.toThrow(CommentDeletionForbiddenError);

    expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
    expect(mocks.createManyJobs).not.toHaveBeenCalled();
    expect(mocks.deleteManyAttachments).not.toHaveBeenCalled();
    expect(mocks.deleteManyRevisions).not.toHaveBeenCalled();
    expect(mocks.deleteComment).not.toHaveBeenCalled();
  });

  it("throws when the comment does not exist", async () => {
    mocks.findById.mockResolvedValue(null);

    await expect(
      deleteComment({
        commentId: "unknown-comment",
        actor: { id: "user-1", role: "USER" },
      }),
    ).rejects.toThrow(DeleteCommentNotFoundError);

    expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
    expect(mocks.deleteComment).not.toHaveBeenCalled();
  });

  it("does not create a deletion job when the comment has no attachments", async () => {
    mocks.findManyByCommentId.mockResolvedValue([]);

    await expect(
      deleteComment({
        commentId: comment.id,
        actor: { id: comment.authorId, role: "USER" },
      }),
    ).resolves.toBeUndefined();

    expect(mocks.createManyJobs).not.toHaveBeenCalled();
    expect(mocks.deleteManyAttachments).toHaveBeenCalledWith(comment.id);
    expect(mocks.deleteManyRevisions).toHaveBeenCalledWith(comment.id);
    expect(mocks.deleteComment).toHaveBeenCalledWith(comment.id);
  });

  it("propagates transaction errors", async () => {
    const error = new Error("Database failure");

    mocks.deleteManyRevisions.mockRejectedValue(error);

    await expect(
      deleteComment({
        commentId: comment.id,
        actor: { id: comment.authorId, role: "USER" },
      }),
    ).rejects.toThrow("Database failure");

    expect(mocks.deleteComment).not.toHaveBeenCalled();
  });
});
