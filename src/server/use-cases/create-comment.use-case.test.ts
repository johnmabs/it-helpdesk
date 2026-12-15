import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findTicketAccessContextById: vi.fn(),
  createComment: vi.fn(),
  attachManyToComment: vi.fn(),
}));

vi.mock("@/server/repositories/ticket.repository", () => ({
  createTicketRepository: vi.fn(() => ({
    findAccessContextById: mocks.findTicketAccessContextById,
  })),
}));

vi.mock("@/server/repositories/comment.repository", () => ({
  createCommentRepository: vi.fn(() => ({
    create: mocks.createComment,
  })),
}));

vi.mock("@/server/repositories/attachment.repository", () => ({
  createAttachmentRepository: vi.fn(() => ({
    attachManyToComment: mocks.attachManyToComment,
  })),
}));

import {
  CommentAttachmentsUnavailableError,
  CommentContentInvalidError,
  CommentCreationForbiddenError,
  CreateCommentTicketNotFoundError,
  TicketCommentsClosedError,
} from "./create-comment.errors";
import { createCreateCommentUseCase } from "./create-comment.use-case";
import type { TicketAccessContextRecord } from "@/server/repositories/ticket.repository";

const createComment = createCreateCommentUseCase({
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
  content: "A new comment",
  author: {
    id: "user-1",
    fullName: "Requester",
  },
  createdAt: new Date(),
  updatedAt: new Date(),
};

const input = {
  ticketId: ticket.id,
  actor: {
    id: "user-1",
    role: "USER" as const,
  },
  content: "A new comment",
};

describe("createComment", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.transaction.mockImplementation(async (callback) =>
      callback({} as never),
    );

    mocks.findTicketAccessContextById.mockResolvedValue(ticket);
    mocks.createComment.mockResolvedValue(comment);
    mocks.attachManyToComment.mockResolvedValue(0);
  });

  it("creates a comment on the requester's own ticket", async () => {
    await expect(createComment(input)).resolves.toEqual(comment);

    expect(mocks.createComment).toHaveBeenCalledWith({
      ticketId: ticket.id,
      authorId: input.actor.id,
      content: input.content,
    });

    expect(mocks.attachManyToComment).not.toHaveBeenCalled();
  });

  it("allows the currently assigned technician to comment on a ticket", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      currentAssigneeId: "technician-1",
      lastAssigneeId: "technician-1",
    });

    await expect(
      createComment({
        ...input,
        actor: {
          id: "technician-1",
          role: "TECHNICIAN",
        },
      }),
    ).resolves.toEqual(comment);

    expect(mocks.createComment).toHaveBeenCalledWith({
      ticketId: ticket.id,
      authorId: "technician-1",
      content: input.content,
    });
  });

  it("rejects technicians who are not currently assigned to a ticket", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      currentAssigneeId: "technician-2",
      lastAssigneeId: "technician-2",
    });

    await expect(
      createComment({
        ...input,
        actor: {
          id: "technician-1",
          role: "TECHNICIAN",
        },
      }),
    ).rejects.toThrow(CommentCreationForbiddenError);

    expect(mocks.createComment).not.toHaveBeenCalled();
    expect(mocks.attachManyToComment).not.toHaveBeenCalled();
  });

  it("rejects comments from the last assigned technician on a closed ticket", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      status: "CLOSED",
      currentAssigneeId: null,
      lastAssigneeId: "technician-1",
    });

    await expect(
      createComment({
        ...input,
        actor: {
          id: "technician-1",
          role: "TECHNICIAN",
        },
      }),
    ).rejects.toThrow(TicketCommentsClosedError);

    expect(mocks.createComment).not.toHaveBeenCalled();
  });

  it("rejects unauthorized technicians without exposing the closed ticket status", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      status: "CLOSED",
      currentAssigneeId: null,
      lastAssigneeId: "technician-2",
    });

    await expect(
      createComment({
        ...input,
        actor: {
          id: "technician-1",
          role: "TECHNICIAN",
        },
      }),
    ).rejects.toThrow(CommentCreationForbiddenError);

    expect(mocks.createComment).not.toHaveBeenCalled();
  });

  it("allows administrators to comment on active tickets", async () => {
    await expect(
      createComment({
        ...input,
        actor: {
          id: "admin-1",
          role: "ADMIN",
        },
      }),
    ).resolves.toEqual(comment);
  });

  it("rejects users commenting on another user's ticket", async () => {
    await expect(
      createComment({
        ...input,
        actor: {
          id: "other-user",
          role: "USER",
        },
      }),
    ).rejects.toThrow(CommentCreationForbiddenError);

    expect(mocks.createComment).not.toHaveBeenCalled();
  });

  it("throws when the ticket does not exist", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue(null);

    await expect(createComment(input)).rejects.toThrow(
      CreateCommentTicketNotFoundError,
    );

    expect(mocks.createComment).not.toHaveBeenCalled();
  });

  it.each(["CLOSED", "CANCELLED"] as const)(
    "rejects comments on %s tickets",
    async (status) => {
      mocks.findTicketAccessContextById.mockResolvedValue({
        ...ticket,
        status,
      });

      await expect(createComment(input)).rejects.toThrow(
        TicketCommentsClosedError,
      );

      expect(mocks.createComment).not.toHaveBeenCalled();
    },
  );

  it("allows comments on resolved tickets", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      status: "RESOLVED",
    });

    await expect(createComment(input)).resolves.toEqual(comment);
  });

  it("rejects empty content", async () => {
    await expect(
      createComment({
        ...input,
        content: "",
      }),
    ).rejects.toThrow(CommentContentInvalidError);

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects whitespace-only content", async () => {
    await expect(
      createComment({
        ...input,
        content: "   \n\t  ",
      }),
    ).rejects.toThrow(CommentContentInvalidError);

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("attaches the supplied attachments to the created comment", async () => {
    mocks.attachManyToComment.mockResolvedValue(2);

    await expect(
      createComment({
        ...input,
        attachmentIds: ["attachment-1", "attachment-2"],
      }),
    ).resolves.toEqual(comment);

    expect(mocks.attachManyToComment).toHaveBeenCalledWith({
      ids: ["attachment-1", "attachment-2"],
      ticketId: ticket.id,
      commentId: comment.id,
      uploadedById: input.actor.id,
    });
  });

  it("deduplicates attachment identifiers", async () => {
    mocks.attachManyToComment.mockResolvedValue(1);

    await createComment({
      ...input,
      attachmentIds: ["attachment-1", "attachment-1"],
    });

    expect(mocks.attachManyToComment).toHaveBeenCalledWith({
      ids: ["attachment-1"],
      ticketId: ticket.id,
      commentId: comment.id,
      uploadedById: input.actor.id,
    });
  });

  it("rejects when not all attachments can be attached", async () => {
    mocks.attachManyToComment.mockResolvedValue(1);

    await expect(
      createComment({
        ...input,
        attachmentIds: ["attachment-1", "attachment-2"],
      }),
    ).rejects.toThrow(CommentAttachmentsUnavailableError);
  });

  it("propagates comment creation errors", async () => {
    mocks.createComment.mockRejectedValue(new Error("Comment creation failed"));

    await expect(createComment(input)).rejects.toThrow(
      "Comment creation failed",
    );

    expect(mocks.attachManyToComment).not.toHaveBeenCalled();
  });

  it("propagates attachment association errors", async () => {
    mocks.attachManyToComment.mockRejectedValue(
      new Error("Attachment association failed"),
    );

    await expect(
      createComment({
        ...input,
        attachmentIds: ["attachment-1"],
      }),
    ).rejects.toThrow("Attachment association failed");
  });
});
