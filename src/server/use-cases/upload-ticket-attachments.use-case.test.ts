import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findTicketById: vi.fn(),
  validateFiles: vi.fn(),
  write: vi.fn(),
  createAttachment: vi.fn(),
  createManyDeletionJobs: vi.fn(),
  createStorageKey: vi.fn(),
  createWriteSignal: vi.fn(),
}));

vi.mock("@/server/repositories/ticket.repository", () => ({
  createTicketRepository: vi.fn(() => ({
    findById: mocks.findTicketById,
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

const file = new File(["test content"], "document.pdf", {
  type: "application/pdf",
});

const validatedFile = {
  file,
  originalName: "document.pdf",
  mimeType: "application/pdf" as const,
  size: file.size,
};

const ticket = {
  id: "ticket-1",
  requesterId: "user-1",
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

    mocks.findTicketById.mockResolvedValue(ticket);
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

  it("allows technicians to upload attachments to any ticket", async () => {
    await expect(
      createUploadTicketAttachments({
        ...input,
        actor: {
          id: "technician-1",
          role: "TECHNICIAN",
        },
      }),
    ).resolves.toEqual([attachment]);
  });

  it("allows administrators to upload attachments to any ticket", async () => {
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
    mocks.findTicketById.mockResolvedValue(null);

    await expect(createUploadTicketAttachments(input)).rejects.toThrow(
      UploadTicketAttachmentsTicketNotFoundError,
    );

    expect(mocks.validateFiles).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it.each(["CLOSED", "CANCELLED"] as const)(
    "rejects uploads to %s tickets",
    async (status) => {
      mocks.findTicketById.mockResolvedValue({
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
    mocks.findTicketById.mockResolvedValue({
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
    mocks.findTicketById.mockResolvedValueOnce(ticket).mockResolvedValueOnce({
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
});
