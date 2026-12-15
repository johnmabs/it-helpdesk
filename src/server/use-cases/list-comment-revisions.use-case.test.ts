import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findCommentById: vi.fn(),
  findTicketAccessContextById: vi.fn(),
  findManyByCommentId: vi.fn(),
}));

vi.mock("@/server/repositories/comment.repository", () => ({
  createCommentRepository: vi.fn(() => ({
    findById: mocks.findCommentById,
  })),
}));

vi.mock("@/server/repositories/ticket.repository", () => ({
  createTicketRepository: vi.fn(() => ({
    findAccessContextById: mocks.findTicketAccessContextById,
  })),
}));

vi.mock("@/server/repositories/comment-revision.repository", () => ({
  createCommentRevisionRepository: vi.fn(() => ({
    findManyByCommentId: mocks.findManyByCommentId,
  })),
}));

import {
  CommentRevisionListingForbiddenError,
  ListCommentRevisionsCommentNotFoundError,
  ListCommentRevisionsTicketNotFoundError,
} from "./list-comment-revisions.errors";

import { createListCommentRevisionsUseCase } from "./list-comment-revisions.use-case";

import type { TicketAccessContextRecord } from "@/server/repositories/ticket.repository";

const listCommentRevisions = createListCommentRevisionsUseCase({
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
  ticketId: ticket.id,
};

const revisions = [
  {
    id: "revision-1",
    commentId: comment.id,
    content: "Original content",
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
  },
  {
    id: "revision-2",
    commentId: comment.id,
    content: "Updated content",
    createdAt: new Date("2026-12-02T10:00:00.000Z"),
  },
];

const input = {
  commentId: comment.id,
  actor: {
    id: "user-1",
    role: "USER" as const,
  },
};

describe("listCommentRevisions", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.transaction.mockImplementation(async (callback) =>
      callback({} as never),
    );

    mocks.findCommentById.mockResolvedValue(comment);
    mocks.findTicketAccessContextById.mockResolvedValue(ticket);
    mocks.findManyByCommentId.mockResolvedValue(revisions);
  });

  it("returns comment revisions in chronological order", async () => {
    await expect(listCommentRevisions(input)).resolves.toEqual(revisions);

    expect(mocks.findManyByCommentId).toHaveBeenCalledWith(comment.id);
  });

  it("returns an empty array when the comment has no revisions", async () => {
    mocks.findManyByCommentId.mockResolvedValue([]);

    await expect(listCommentRevisions(input)).resolves.toEqual([]);
  });

  it("allows the currently assigned technician to view comment revisions", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      currentAssigneeId: "technician-1",
      lastAssigneeId: "technician-1",
    });

    await expect(
      listCommentRevisions({
        ...input,
        actor: { id: "technician-1", role: "TECHNICIAN" },
      }),
    ).resolves.toEqual(revisions);
  });

  it("rejects technicians who are not currently assigned to an active ticket", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      currentAssigneeId: "technician-2",
      lastAssigneeId: "technician-2",
    });

    await expect(
      listCommentRevisions({
        ...input,
        actor: { id: "technician-1", role: "TECHNICIAN" },
      }),
    ).rejects.toThrow(CommentRevisionListingForbiddenError);

    expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
  });

  it("allows the last assigned technician to view a closed ticket's comment revisions", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      status: "CLOSED",
      currentAssigneeId: null,
      lastAssigneeId: "technician-1",
    });

    await expect(
      listCommentRevisions({
        ...input,
        actor: { id: "technician-1", role: "TECHNICIAN" },
      }),
    ).resolves.toEqual(revisions);
  });

  it("rejects technicians who were not the last assignee of a closed ticket", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      status: "CLOSED",
      currentAssigneeId: null,
      lastAssigneeId: "technician-2",
    });

    await expect(
      listCommentRevisions({
        ...input,
        actor: { id: "technician-1", role: "TECHNICIAN" },
      }),
    ).rejects.toThrow(CommentRevisionListingForbiddenError);

    expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
  });

  it("allows administrators to view any comment's revisions", async () => {
    await expect(
      listCommentRevisions({
        ...input,
        actor: { id: "admin-1", role: "ADMIN" },
      }),
    ).resolves.toEqual(revisions);
  });

  it("rejects users viewing another user's comment revisions", async () => {
    await expect(
      listCommentRevisions({
        ...input,
        actor: { id: "other-user", role: "USER" },
      }),
    ).rejects.toThrow(CommentRevisionListingForbiddenError);

    expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
  });

  it("throws when the comment does not exist", async () => {
    mocks.findCommentById.mockResolvedValue(null);

    await expect(listCommentRevisions(input)).rejects.toThrow(
      ListCommentRevisionsCommentNotFoundError,
    );

    expect(mocks.findTicketAccessContextById).not.toHaveBeenCalled();
    expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
  });

  it("throws when the ticket does not exist", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue(null);

    await expect(listCommentRevisions(input)).rejects.toThrow(
      ListCommentRevisionsTicketNotFoundError,
    );

    expect(mocks.findManyByCommentId).not.toHaveBeenCalled();
  });

  it("propagates comment repository errors", async () => {
    mocks.findCommentById.mockRejectedValue(
      new Error("Comment retrieval failed"),
    );

    await expect(listCommentRevisions(input)).rejects.toThrow(
      "Comment retrieval failed",
    );
  });

  it("propagates ticket repository errors", async () => {
    mocks.findTicketAccessContextById.mockRejectedValue(
      new Error("Ticket retrieval failed"),
    );

    await expect(listCommentRevisions(input)).rejects.toThrow(
      "Ticket retrieval failed",
    );
  });

  it("propagates revision repository errors", async () => {
    mocks.findManyByCommentId.mockRejectedValue(
      new Error("Revision retrieval failed"),
    );

    await expect(listCommentRevisions(input)).rejects.toThrow(
      "Revision retrieval failed",
    );
  });
});
