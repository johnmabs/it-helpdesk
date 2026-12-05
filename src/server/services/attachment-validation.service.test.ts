import { describe, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";

import {
  AttachmentFileEmptyError,
  AttachmentFileTooLargeError,
  AttachmentFileTypeMismatchError,
  AttachmentInvalidFileError,
  AttachmentUnsupportedTypeError,
  AttachmentTooManyFilesError,
} from "./attachment-validation.errors";

import { createAttachmentValidationService } from "./attachment-validation.service";

vi.mock("server-only", () => ({}));

function createFile(name: string, content: Uint8Array, type = ""): File {
  const bytes = new Uint8Array(content.byteLength);
  bytes.set(content);

  return new File([bytes.buffer], name, { type });
}

function createArchive(entries: Record<string, Uint8Array>): Uint8Array {
  return zipSync(entries);
}

const ZIP_ARCHIVE = createArchive({
  "document.txt": strToU8("Valid ZIP archive"),
});

function createDocxArchive(): Uint8Array {
  return createArchive({
    "[Content_Types].xml": strToU8("<Types></Types>"),
    "word/document.xml": strToU8("<document></document>"),
  });
}

function createXlsxArchive(): Uint8Array {
  return createArchive({
    "[Content_Types].xml": strToU8("<Types></Types>"),
    "xl/workbook.xml": strToU8("<workbook></workbook>"),
  });
}

function createPptxArchive(): Uint8Array {
  return createArchive({
    "[Content_Types].xml": strToU8("<Types></Types>"),
    "ppt/presentation.xml": strToU8("<presentation></presentation>"),
  });
}

const JPEG_SIGNATURE = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

const PNG_SIGNATURE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02,
  0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde,
]);

const WEBP_SIGNATURE = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

const PDF_SIGNATURE = new TextEncoder().encode("%PDF-1.7\n");

describe("AttachmentValidationService", () => {
  const service = createAttachmentValidationService();

  describe("validateFile", () => {
    it.each([
      ["photo.jpg", JPEG_SIGNATURE, "image/jpeg"],
      ["photo.jpeg", JPEG_SIGNATURE, "image/jpeg"],
      ["photo.png", PNG_SIGNATURE, "image/png"],
      ["photo.webp", WEBP_SIGNATURE, "image/webp"],
      ["document.pdf", PDF_SIGNATURE, "application/pdf"],
      ["archive.zip", ZIP_ARCHIVE, "application/zip"],
    ])("accepts a supported file: %s", async (name, content, mimeType) => {
      const file = createFile(name, content);

      const result = await service.validateFile(file);

      expect(result).toEqual({
        file,
        originalName: name,
        mimeType,
        size: file.size,
      });
    });

    it("rejects an empty file", async () => {
      const file = createFile("empty.pdf", new Uint8Array());

      await expect(service.validateFile(file)).rejects.toThrow(
        AttachmentFileEmptyError,
      );
    });

    it("rejects a file exceeding the individual size limit", async () => {
      const file = new File(
        [new Uint8Array(10 * 1024 * 1024 + 1)],
        "large.pdf",
      );

      await expect(service.validateFile(file)).rejects.toThrow(
        AttachmentFileTooLargeError,
      );
    });

    it("rejects an unsupported extension", async () => {
      const file = createFile("script.exe", PDF_SIGNATURE);

      await expect(service.validateFile(file)).rejects.toThrow(
        AttachmentUnsupportedTypeError,
      );
    });

    it("rejects an extension and content mismatch", async () => {
      const file = createFile("photo.png", JPEG_SIGNATURE);

      await expect(service.validateFile(file)).rejects.toThrow(
        AttachmentFileTypeMismatchError,
      );
    });

    it("rejects content with no detectable file signature", async () => {
      const file = createFile(
        "document.pdf",
        new TextEncoder().encode("This is not a PDF file."),
      );

      await expect(service.validateFile(file)).rejects.toThrow(
        AttachmentInvalidFileError,
      );
    });

    it("does not trust the browser-provided MIME type", async () => {
      const file = createFile("photo.jpg", JPEG_SIGNATURE, "application/pdf");

      const result = await service.validateFile(file);

      expect(result.mimeType).toBe("image/jpeg");
    });

    it("accepts uppercase extensions", async () => {
      const file = createFile("PHOTO.JPG", JPEG_SIGNATURE);

      const result = await service.validateFile(file);

      expect(result.mimeType).toBe("image/jpeg");
    });

    it.each([
      [
        "document.docx",
        createDocxArchive,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ],
      [
        "spreadsheet.xlsx",
        createXlsxArchive,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ],
      [
        "presentation.pptx",
        createPptxArchive,
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      ],
    ] as const)(
      "accepts a valid Office document: %s",
      async (name, createContent, expectedMimeType) => {
        const file = createFile(name, createContent());

        const result = await service.validateFile(file);

        expect(result.mimeType).toBe(expectedMimeType);
      },
    );

    it.each(["document.docx", "spreadsheet.xlsx", "presentation.pptx"])(
      "rejects a ZIP archive renamed as an Office document: %s",
      async (name) => {
        const archive = createArchive({
          "document.txt": strToU8("Not an Office document"),
        });

        const file = createFile(name, archive);

        await expect(service.validateFile(file)).rejects.toThrow(
          AttachmentInvalidFileError,
        );
      },
    );

    it("rejects an Office document missing a required entry", async () => {
      const archive = createArchive({
        "[Content_Types].xml": strToU8("<Types></Types>"),
      });

      const file = createFile("document.docx", archive);

      await expect(service.validateFile(file)).rejects.toThrow(
        AttachmentInvalidFileError,
      );
    });
  });

  describe("validateFiles", () => {
    it("rejects more than the maximum number of files", async () => {
      const files = Array.from({ length: 6 }, (_, index) =>
        createFile(`photo-${index}.jpg`, JPEG_SIGNATURE),
      );

      await expect(service.validateFiles(files)).rejects.toBeInstanceOf(
        AttachmentTooManyFilesError,
      );
    });

    it("accepts an empty file list", async () => {
      await expect(service.validateFiles([])).resolves.toEqual([]);
    });

    it("accepts the maximum number of valid files", async () => {
      const files = Array.from({ length: 5 }, (_, index) =>
        createFile(`photo-${index}.jpg`, JPEG_SIGNATURE),
      );

      const result = await service.validateFiles(files);

      expect(result).toHaveLength(5);
      expect(result.map((file) => file.originalName)).toEqual([
        "photo-0.jpg",
        "photo-1.jpg",
        "photo-2.jpg",
        "photo-3.jpg",
        "photo-4.jpg",
      ]);
    });

    it("rejects the entire operation when one file is invalid", async () => {
      const files = [
        createFile("photo.jpg", JPEG_SIGNATURE),
        createFile("document.exe", JPEG_SIGNATURE),
        createFile("photo-2.jpg", JPEG_SIGNATURE),
      ];

      await expect(service.validateFiles(files)).rejects.toThrow();
    });
  });
});
