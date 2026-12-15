import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findById: vi.fn(),
  deleteComment: vi.fn(),
  findManyByCommentId: vi.fn(),
  findTicketAccessContextById: vi.fn(),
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

vi.mock("@/server/repositories/ticket.repository", () => ({
  createTicketRepository: vi.fn(() => ({
    findAccessContextById: mocks.findTicketAccessContextById,
  })),
}));

import {
  CommentDeletionForbiddenError,
  DeleteCommentNotFoundError,
} from "./delete-comment.errors";
import { createDeleteCommentUseCase } from "./delete-comment.use-case";
import type { TicketAccessContextRecord } from "@/server/repositories/ticket.repository";

const deleteComment = createDeleteCommentUseCase({
  transaction: mocks.transaction,
});

const ticket: TicketAccessContextRecord = {
  id: "ticket-1",
  requesterId: "user-1",
  currentAssigneeId: null,
  lastAssigneeId: null,
  status: "OPEN",
};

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
    mocks.findTicketAccessContextById.mockResolvedValue(ticket);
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

  it("rejects deletion by an assigned technician who is not the author", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      currentAssigneeId: "technician-1",
      lastAssigneeId: "technician-1",
    });

    await expect(
      deleteComment({
        commentId: comment.id,
        actor: { id: "technician-1", role: "TECHNICIAN" },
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

  it("allows the currently assigned technician to delete their own comment", async () => {
    mocks.findById.mockResolvedValue({
      ...comment,
      authorId: "technician-1",
    });

    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      currentAssigneeId: "technician-1",
      lastAssigneeId: "technician-1",
    });

    await expect(
      deleteComment({
        commentId: comment.id,
        actor: { id: "technician-1", role: "TECHNICIAN" },
      }),
    ).resolves.toBeUndefined();

    expect(mocks.deleteComment).toHaveBeenCalledWith(comment.id);
  });

  it("rejects deletion by a technician who is no longer assigned", async () => {
    mocks.findById.mockResolvedValue({
      ...comment,
      authorId: "technician-1",
    });

    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      currentAssigneeId: "technician-2",
      lastAssigneeId: "technician-2",
    });

    await expect(
      deleteComment({
        commentId: comment.id,
        actor: { id: "technician-1", role: "TECHNICIAN" },
      }),
    ).rejects.toThrow(CommentDeletionForbiddenError);

    expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
    expect(mocks.createManyJobs).not.toHaveBeenCalled();
    expect(mocks.deleteManyAttachments).not.toHaveBeenCalled();
    expect(mocks.deleteManyRevisions).not.toHaveBeenCalled();
    expect(mocks.deleteComment).not.toHaveBeenCalled();
  });

  it.each(["CLOSED", "CANCELLED"] as const)(
    "rejects comment deletion by the author on %s tickets",
    async (status) => {
      mocks.findTicketAccessContextById.mockResolvedValue({
        ...ticket,
        status,
      });

      await expect(
        deleteComment({
          commentId: comment.id,
          actor: { id: comment.authorId, role: "USER" },
        }),
      ).rejects.toThrow(CommentDeletionForbiddenError);

      expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
      expect(mocks.createManyJobs).not.toHaveBeenCalled();
      expect(mocks.deleteManyAttachments).not.toHaveBeenCalled();
      expect(mocks.deleteManyRevisions).not.toHaveBeenCalled();
      expect(mocks.deleteComment).not.toHaveBeenCalled();
    },
  );

  it("rejects comment deletion by an administrator on a closed ticket", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      status: "CLOSED",
    });

    await expect(
      deleteComment({
        commentId: comment.id,
        actor: { id: "admin-1", role: "ADMIN" },
      }),
    ).rejects.toThrow(CommentDeletionForbiddenError);

    expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
    expect(mocks.createManyJobs).not.toHaveBeenCalled();
    expect(mocks.deleteManyAttachments).not.toHaveBeenCalled();
    expect(mocks.deleteManyRevisions).not.toHaveBeenCalled();
    expect(mocks.deleteComment).not.toHaveBeenCalled();
  });

  it("rejects comment deletion when the ticket cannot be found", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue(null);

    await expect(
      deleteComment({
        commentId: comment.id,
        actor: { id: comment.authorId, role: "USER" },
      }),
    ).rejects.toThrow(CommentDeletionForbiddenError);

    expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
    expect(mocks.createManyJobs).not.toHaveBeenCalled();
    expect(mocks.deleteManyAttachments).not.toHaveBeenCalled();
    expect(mocks.deleteManyRevisions).not.toHaveBeenCalled();
    expect(mocks.deleteComment).not.toHaveBeenCalled();
  });
});
