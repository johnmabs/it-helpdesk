import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findTicketAccessContextById: vi.fn(),
  validateFiles: vi.fn(),
  write: vi.fn(),
  createAttachment: vi.fn(),
  createManyDeletionJobs: vi.fn(),
  createStorageKey: vi.fn(),
  createWriteSignal: vi.fn(),
}));

vi.mock("@/server/repositories/ticket.repository", () => ({
  createTicketRepository: vi.fn(() => ({
    findAccessContextById: mocks.findTicketAccessContextById,
  })),
}));

vi.mock("@/server/repositories/attachment.repository", () => ({
  createAttachmentRepository: vi.fn(() => ({
    create: mocks.createAttachment,
  })),
}));

vi.mock("@/server/repositories/file-deletion-job.repository", () => ({
  createFileDeletionJobRepository: vi.fn(() => ({
    createMany: mocks.createManyDeletionJobs,
  })),
}));

import {
  UploadTicketAttachmentsForbiddenError,
  UploadTicketAttachmentsTicketClosedError,
  UploadTicketAttachmentsTicketNotFoundError,
} from "./upload-ticket-attachments.errors";
import { createUploadTicketAttachmentsUseCase } from "./upload-ticket-attachments.use-case";
import type { TicketAccessContextRecord } from "@/server/repositories/ticket.repository";

const file = new File(["test content"], "document.pdf", {
  type: "application/pdf",
});

const validatedFile = {
  file,
  originalName: "document.pdf",
  mimeType: "application/pdf" as const,
  size: file.size,
};

const ticket: TicketAccessContextRecord = {
  id: "ticket-1",
  requesterId: "user-1",
  currentAssigneeId: null,
  lastAssigneeId: null,
  status: "OPEN",
};

const attachment = {
  id: "attachment-1",
  ticketId: ticket.id,
  commentId: null,
  uploadedById: "user-1",
  originalName: validatedFile.originalName,
  storageKey: "storage-key-1",
  mimeType: validatedFile.mimeType,
  size: validatedFile.size,
};

const input = {
  ticketId: ticket.id,
  actor: {
    id: "user-1",
    role: "USER" as const,
  },
  files: [file],
};

const createUploadTicketAttachments = createUploadTicketAttachmentsUseCase({
  transaction: mocks.transaction,
  validationService: {
    validateFile: vi.fn(),
    validateFiles: mocks.validateFiles,
  },
  storageService: {
    write: mocks.write,
    delete: vi.fn(),
  },
  createStorageKey: mocks.createStorageKey,
  createWriteSignal: mocks.createWriteSignal,
});

describe("uploadTicketAttachments", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.transaction.mockImplementation(async (callback) =>
      callback({} as never),
    );

    mocks.findTicketAccessContextById.mockResolvedValue(ticket);
    mocks.validateFiles.mockResolvedValue([validatedFile]);
    mocks.write.mockResolvedValue(undefined);
    mocks.createAttachment.mockResolvedValue(attachment);
    mocks.createManyDeletionJobs.mockResolvedValue(1);
    mocks.createStorageKey.mockReturnValue("storage-key-1");
    mocks.createWriteSignal.mockReturnValue(AbortSignal.timeout(240_000));
  });

  it("uploads attachments to the requester's own ticket", async () => {
    await expect(createUploadTicketAttachments(input)).resolves.toEqual([
      attachment,
    ]);

    expect(mocks.write).toHaveBeenCalledWith(
      "storage-key-1",
      expect.any(Uint8Array),
      expect.objectContaining({
        contentType: "application/pdf",
        signal: expect.any(AbortSignal),
      }),
    );

    expect(mocks.createAttachment).toHaveBeenCalledWith({
      ticketId: ticket.id,
      commentId: null,
      uploadedById: input.actor.id,
      originalName: validatedFile.originalName,
      storageKey: "storage-key-1",
      mimeType: validatedFile.mimeType,
      size: validatedFile.size,
    });

    expect(mocks.createManyDeletionJobs).not.toHaveBeenCalled();
  });

  it("allows the currently assigned technician to upload attachments", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      currentAssigneeId: "technician-1",
      lastAssigneeId: "technician-1",
    });

    await expect(
      createUploadTicketAttachments({
        ...input,
        actor: {
          id: "technician-1",
          role: "TECHNICIAN",
        },
      }),
    ).resolves.toEqual([attachment]);

    expect(mocks.createAttachment).toHaveBeenCalledWith(
      expect.objectContaining({
        uploadedById: "technician-1",
      }),
    );
  });

  it("allows administrators to upload attachments to non-terminal tickets", async () => {
    await expect(
      createUploadTicketAttachments({
        ...input,
        actor: {
          id: "admin-1",
          role: "ADMIN",
        },
      }),
    ).resolves.toEqual([attachment]);
  });

  it("rejects users uploading to another user's ticket", async () => {
    await expect(
      createUploadTicketAttachments({
        ...input,
        actor: {
          id: "other-user",
          role: "USER",
        },
      }),
    ).rejects.toThrow(UploadTicketAttachmentsForbiddenError);

    expect(mocks.validateFiles).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it("throws when the ticket does not exist", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue(null);

    await expect(createUploadTicketAttachments(input)).rejects.toThrow(
      UploadTicketAttachmentsTicketNotFoundError,
    );

    expect(mocks.validateFiles).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it.each(["CLOSED", "CANCELLED"] as const)(
    "rejects uploads to %s tickets",
    async (status) => {
      mocks.findTicketAccessContextById.mockResolvedValue({
        ...ticket,
        status,
      });

      await expect(createUploadTicketAttachments(input)).rejects.toThrow(
        UploadTicketAttachmentsTicketClosedError,
      );

      expect(mocks.validateFiles).not.toHaveBeenCalled();
      expect(mocks.write).not.toHaveBeenCalled();
    },
  );

  it("allows uploads to resolved tickets", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      status: "RESOLVED",
    });

    await expect(createUploadTicketAttachments(input)).resolves.toEqual([
      attachment,
    ]);
  });

  it("validates all files before writing any file", async () => {
    mocks.validateFiles.mockRejectedValue(new Error("File validation failed"));

    await expect(createUploadTicketAttachments(input)).rejects.toThrow(
      "File validation failed",
    );

    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.createAttachment).not.toHaveBeenCalled();
    expect(mocks.createManyDeletionJobs).not.toHaveBeenCalled();
  });

  it("returns an empty array when no files are provided", async () => {
    mocks.validateFiles.mockResolvedValue([]);

    await expect(
      createUploadTicketAttachments({
        ...input,
        files: [],
      }),
    ).resolves.toEqual([]);

    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.createAttachment).not.toHaveBeenCalled();
  });

  it("schedules cleanup when storage writing fails", async () => {
    mocks.write.mockRejectedValue(new Error("Storage write failed"));

    await expect(createUploadTicketAttachments(input)).rejects.toThrow(
      "Storage write failed",
    );

    expect(mocks.createManyDeletionJobs).toHaveBeenCalledWith([
      "storage-key-1",
    ]);

    expect(mocks.createAttachment).not.toHaveBeenCalled();
  });

  it("schedules cleanup when metadata creation fails", async () => {
    mocks.createAttachment.mockRejectedValue(
      new Error("Attachment creation failed"),
    );

    await expect(createUploadTicketAttachments(input)).rejects.toThrow(
      "Attachment creation failed",
    );

    expect(mocks.createManyDeletionJobs).toHaveBeenCalledWith([
      "storage-key-1",
    ]);
  });

  it("throws an AggregateError when cleanup scheduling also fails", async () => {
    mocks.write.mockRejectedValue(new Error("Storage write failed"));
    mocks.createManyDeletionJobs.mockRejectedValue(
      new Error("Cleanup scheduling failed"),
    );

    await expect(createUploadTicketAttachments(input)).rejects.toThrow(
      AggregateError,
    );
  });

  it("schedules cleanup if the ticket becomes unavailable before metadata creation", async () => {
    mocks.findTicketAccessContextById
      .mockResolvedValueOnce(ticket)
      .mockResolvedValueOnce({
        ...ticket,
        status: "CLOSED",
      });

    await expect(createUploadTicketAttachments(input)).rejects.toThrow(
      UploadTicketAttachmentsTicketClosedError,
    );

    expect(mocks.write).toHaveBeenCalledOnce();
    expect(mocks.createAttachment).not.toHaveBeenCalled();
    expect(mocks.createManyDeletionJobs).toHaveBeenCalledWith([
      "storage-key-1",
    ]);
  });

  it("rejects uploads from a technician who is not assigned to the ticket", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      currentAssigneeId: "technician-2",
      lastAssigneeId: "technician-2",
    });

    await expect(
      createUploadTicketAttachments({
        ...input,
        actor: {
          id: "technician-1",
          role: "TECHNICIAN",
        },
      }),
    ).rejects.toThrow(UploadTicketAttachmentsForbiddenError);

    expect(mocks.validateFiles).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.createAttachment).not.toHaveBeenCalled();
  });

  it("rejects uploads from the last assigned technician on a closed ticket", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      status: "CLOSED",
      currentAssigneeId: null,
      lastAssigneeId: "technician-1",
    });

    await expect(
      createUploadTicketAttachments({
        ...input,
        actor: {
          id: "technician-1",
          role: "TECHNICIAN",
        },
      }),
    ).rejects.toThrow(UploadTicketAttachmentsTicketClosedError);

    expect(mocks.validateFiles).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it("rejects uploads from an unauthorized technician on a closed ticket", async () => {
    mocks.findTicketAccessContextById.mockResolvedValue({
      ...ticket,
      status: "CLOSED",
      currentAssigneeId: null,
      lastAssigneeId: "technician-2",
    });

    await expect(
      createUploadTicketAttachments({
        ...input,
        actor: {
          id: "technician-1",
          role: "TECHNICIAN",
        },
      }),
    ).rejects.toThrow(UploadTicketAttachmentsForbiddenError);

    expect(mocks.validateFiles).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it("schedules cleanup if the technician loses their assignment before metadata creation", async () => {
    mocks.findTicketAccessContextById
      .mockResolvedValueOnce({
        ...ticket,
        currentAssigneeId: "technician-1",
        lastAssigneeId: "technician-1",
      })
      .mockResolvedValueOnce({
        ...ticket,
        currentAssigneeId: "technician-2",
        lastAssigneeId: "technician-2",
      });

    await expect(
      createUploadTicketAttachments({
        ...input,
        actor: {
          id: "technician-1",
          role: "TECHNICIAN",
        },
      }),
    ).rejects.toThrow(UploadTicketAttachmentsForbiddenError);

    expect(mocks.write).toHaveBeenCalledOnce();
    expect(mocks.createAttachment).not.toHaveBeenCalled();

    expect(mocks.createManyDeletionJobs).toHaveBeenCalledWith([
      "storage-key-1",
    ]);
  });
});
