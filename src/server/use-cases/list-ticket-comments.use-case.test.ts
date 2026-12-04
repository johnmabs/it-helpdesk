import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findTicketById: vi.fn(),
  findManyByTicketIdComments: vi.fn(),
  findManyByTicketIdAttachments: vi.fn(),
}));

vi.mock("@/server/repositories/ticket.repository", () => ({
  createTicketRepository: vi.fn(() => ({
    findById: mocks.findTicketById,
  })),
}));

vi.mock("@/server/repositories/comment.repository", () => ({
  createCommentRepository: vi.fn(() => ({
    findManyByTicketId: mocks.findManyByTicketIdComments,
  })),
}));

vi.mock("@/server/repositories/attachment.repository", () => ({
  createAttachmentRepository: vi.fn(() => ({
    findManyByTicketId: mocks.findManyByTicketIdAttachments,
  })),
}));

import {
  CommentListingForbiddenError,
  ListTicketCommentsTicketNotFoundError,
} from "./list-ticket-comments.errors";

import { createListTicketCommentsUseCase } from "./list-ticket-comments.use-case";

const listTicketComments = createListTicketCommentsUseCase({
  transaction: mocks.transaction,
});

const ticket = {
  id: "ticket-1",
  reference: "HD-2026-000001",
  title: "Test ticket",
  description: "Test description",
  status: "OPEN",
  priority: "MEDIUM",
  requesterId: "user-1",
  createdById: "user-1",
  categoryId: "category-1",
  currentAssigneeId: null,
  requester: {
    id: "user-1",
    fullName: "Requester",
    email: "requester@example.com",
    phone: null,
  },
  creator: {
    id: "user-1",
    fullName: "Requester",
  },
  assignee: null,
  category: {
    id: "category-1",
    name: "Hardware",
  },
  createdAt: new Date(),
  updatedAt: new Date(),
};

const comment = {
  id: "comment-1",
  ticketId: "ticket-1",
  authorId: "user-1",
  content: "A comment",
  author: {
    id: "user-1",
    fullName: "Requester",
  },
  createdAt: new Date(),
  updatedAt: new Date(),
};

const attachment = {
  id: "attachment-1",
  ticketId: "ticket-1",
  commentId: "comment-1",
  uploadedById: "user-1",
  originalName: "screenshot.png",
  storageKey: "private/storage/key",
  mimeType: "image/png",
  size: 1024,
  createdAt: new Date(),
};

const input = {
  ticketId: ticket.id,
  actor: {
    id: "user-1",
    role: "USER" as const,
  },
};

describe("listTicketComments", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.transaction.mockImplementation(async (callback) =>
      callback({} as never),
    );

    mocks.findTicketById.mockResolvedValue(ticket);
    mocks.findManyByTicketIdComments.mockResolvedValue([comment]);
    mocks.findManyByTicketIdAttachments.mockResolvedValue([attachment]);
  });

  it("returns comments with their attachments", async () => {
    const result = await listTicketComments(input);

    expect(result).toEqual([
      {
        ...comment,
        attachments: [
          {
            id: attachment.id,
            originalName: attachment.originalName,
            mimeType: attachment.mimeType,
            size: attachment.size,
            uploadedById: attachment.uploadedById,
            createdAt: attachment.createdAt,
          },
        ],
      },
    ]);

    expect(result[0]).not.toHaveProperty("attachments.0.storageKey");
    expect(mocks.findManyByTicketIdComments).toHaveBeenCalledWith(ticket.id);
    expect(mocks.findManyByTicketIdAttachments).toHaveBeenCalledWith(ticket.id);
  });

  it("allows technicians to view any ticket's comments", async () => {
    await expect(
      listTicketComments({
        ...input,
        actor: { id: "technician-1", role: "TECHNICIAN" },
      }),
    ).resolves.toHaveLength(1);
  });

  it("allows administrators to view any ticket's comments", async () => {
    await expect(
      listTicketComments({
        ...input,
        actor: { id: "admin-1", role: "ADMIN" },
      }),
    ).resolves.toHaveLength(1);
  });

  it("rejects users viewing another user's ticket comments", async () => {
    await expect(
      listTicketComments({
        ...input,
        actor: { id: "other-user", role: "USER" },
      }),
    ).rejects.toThrow(CommentListingForbiddenError);

    expect(mocks.findManyByTicketIdComments).not.toHaveBeenCalled();
  });

  it("throws when the ticket does not exist", async () => {
    mocks.findTicketById.mockResolvedValue(null);

    await expect(listTicketComments(input)).rejects.toThrow(
      ListTicketCommentsTicketNotFoundError,
    );

    expect(mocks.findManyByTicketIdComments).not.toHaveBeenCalled();
  });

  it("returns an empty array when the ticket has no comments", async () => {
    mocks.findManyByTicketIdComments.mockResolvedValue([]);

    await expect(listTicketComments(input)).resolves.toEqual([]);

    expect(mocks.findManyByTicketIdAttachments).not.toHaveBeenCalled();
  });

  it("does not return ticket-level attachments", async () => {
    mocks.findManyByTicketIdAttachments.mockResolvedValue([
      {
        ...attachment,
        commentId: null,
      },
    ]);

    await expect(listTicketComments(input)).resolves.toEqual([
      {
        ...comment,
        attachments: [],
      },
    ]);
  });

  it("does not expose storage keys", async () => {
    const result = await listTicketComments(input);

    expect(JSON.stringify(result)).not.toContain("storageKey");
    expect(JSON.stringify(result)).not.toContain(attachment.storageKey);
  });

  it("propagates repository errors", async () => {
    mocks.findManyByTicketIdComments.mockRejectedValue(
      new Error("Comment retrieval failed"),
    );

    await expect(listTicketComments(input)).rejects.toThrow(
      "Comment retrieval failed",
    );
  });
});
