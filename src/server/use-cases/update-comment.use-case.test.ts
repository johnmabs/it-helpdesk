import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findById: vi.fn(),
  updateContent: vi.fn(),
  createRevision: vi.fn(),
}));

vi.mock("@/server/repositories/comment.repository", () => ({
  createCommentRepository: vi.fn(() => ({
    findById: mocks.findById,
    updateContent: mocks.updateContent,
  })),
}));

vi.mock("@/server/repositories/comment-revision.repository", () => ({
  createCommentRevisionRepository: vi.fn(() => ({
    create: mocks.createRevision,
  })),
}));

import {
  CommentUpdateForbiddenError,
  UpdateCommentNotFoundError,
} from "./update-comment.errors";
import { createUpdateCommentUseCase } from "./update-comment.use-case";

const updateComment = createUpdateCommentUseCase({
  transaction: mocks.transaction,
});

const comment = {
  id: "comment-1",
  ticketId: "ticket-1",
  authorId: "user-1",
  content: "Original content",
  author: {
    id: "user-1",
    fullName: "Test User",
  },
  createdAt: new Date(),
  updatedAt: new Date(),
};

const updatedComment = {
  ...comment,
  content: "Updated content",
  updatedAt: new Date(),
};

describe("updateComment", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.transaction.mockImplementation(async (callback) =>
      callback({} as never),
    );

    mocks.findById.mockResolvedValue(comment);
    mocks.createRevision.mockResolvedValue({});
    mocks.updateContent.mockResolvedValue(updatedComment);
  });

  it("saves the previous content and updates the comment", async () => {
    await expect(
      updateComment({
        commentId: comment.id,
        actorId: comment.authorId,
        content: "Updated content",
      }),
    ).resolves.toEqual(updatedComment);

    expect(mocks.createRevision).toHaveBeenCalledWith({
      commentId: comment.id,
      content: "Original content",
    });

    expect(mocks.updateContent).toHaveBeenCalledWith(
      comment.id,
      "Updated content",
    );

    expect(mocks.createRevision.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.updateContent.mock.invocationCallOrder[0]!,
    );
  });

  it("rejects modification by someone other than the author", async () => {
    await expect(
      updateComment({
        commentId: comment.id,
        actorId: "other-user",
        content: "Updated content",
      }),
    ).rejects.toThrow(CommentUpdateForbiddenError);

    expect(mocks.createRevision).not.toHaveBeenCalled();
    expect(mocks.updateContent).not.toHaveBeenCalled();
  });

  it("throws when the comment does not exist", async () => {
    mocks.findById.mockResolvedValue(null);

    await expect(
      updateComment({
        commentId: "unknown-comment",
        actorId: "user-1",
        content: "Updated content",
      }),
    ).rejects.toThrow(UpdateCommentNotFoundError);

    expect(mocks.createRevision).not.toHaveBeenCalled();
    expect(mocks.updateContent).not.toHaveBeenCalled();
  });

  it("does not create a revision when the content is unchanged", async () => {
    await expect(
      updateComment({
        commentId: comment.id,
        actorId: comment.authorId,
        content: comment.content,
      }),
    ).resolves.toEqual(comment);

    expect(mocks.createRevision).not.toHaveBeenCalled();
    expect(mocks.updateContent).not.toHaveBeenCalled();
  });

  it("propagates revision creation errors", async () => {
    mocks.createRevision.mockRejectedValue(
      new Error("Revision creation failed"),
    );

    await expect(
      updateComment({
        commentId: comment.id,
        actorId: comment.authorId,
        content: "Updated content",
      }),
    ).rejects.toThrow("Revision creation failed");

    expect(mocks.updateContent).not.toHaveBeenCalled();
  });

  it("propagates comment update errors", async () => {
    mocks.updateContent.mockRejectedValue(new Error("Comment update failed"));

    await expect(
      updateComment({
        commentId: comment.id,
        actorId: comment.authorId,
        content: "Updated content",
      }),
    ).rejects.toThrow("Comment update failed");
  });
});
