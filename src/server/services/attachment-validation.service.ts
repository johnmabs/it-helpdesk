import "server-only";

import { fileTypeFromBuffer } from "file-type";
import {
  AttachmentFileEmptyError,
  AttachmentFileTooLargeError,
  AttachmentFileTypeMismatchError,
  AttachmentInvalidFileError,
  AttachmentUnsupportedTypeError,
  AttachmentTooManyFilesError,
  AttachmentTotalSizeExceededError,
} from "./attachment-validation.errors";
import { createZipArchiveInspector } from "./zip-archive-inspector.service";

export const ATTACHMENT_LIMITS = {
  maxFileSize: 10 * 1024 * 1024,
  maxFilesPerOperation: 5,
  maxTotalSize: 50 * 1024 * 1024,
} as const;

const ALLOWED_FILE_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx":
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
} as const;

export type AllowedAttachmentMimeType =
  (typeof ALLOWED_FILE_TYPES)[keyof typeof ALLOWED_FILE_TYPES];

const ZIP_REQUIRED_ENTRIES: Partial<
  Record<AllowedAttachmentMimeType, readonly string[]>
> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [
    "[Content_Types].xml",
    "word/document.xml",
  ],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [
    "[Content_Types].xml",
    "xl/workbook.xml",
  ],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [
    "[Content_Types].xml",
    "ppt/presentation.xml",
  ],
};

export type ValidatedAttachment = {
  file: File;
  originalName: string;
  mimeType: AllowedAttachmentMimeType;
  size: number;
};

export type AttachmentValidationService = {
  validateFile(file: File): Promise<ValidatedAttachment>;
  validateFiles(files: File[]): Promise<ValidatedAttachment[]>;
};

export function createAttachmentValidationService(): AttachmentValidationService {
  const zipInspector = createZipArchiveInspector();

  async function validateFile(file: File): Promise<ValidatedAttachment> {
    if (file.size === 0) {
      throw new AttachmentFileEmptyError(file.name);
    }

    if (file.size > ATTACHMENT_LIMITS.maxFileSize) {
      throw new AttachmentFileTooLargeError(
        file.name,
        ATTACHMENT_LIMITS.maxFileSize,
      );
    }

    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();

    if (!Object.hasOwn(ALLOWED_FILE_TYPES, extension)) {
      throw new AttachmentUnsupportedTypeError(file.name);
    }

    const expectedMimeType =
      ALLOWED_FILE_TYPES[extension as keyof typeof ALLOWED_FILE_TYPES];

    const buffer = new Uint8Array(await file.arrayBuffer());

    let detectedType;

    try {
      detectedType = await fileTypeFromBuffer(buffer);
    } catch {
      throw new AttachmentInvalidFileError(file.name);
    }

    if (!detectedType) {
      throw new AttachmentInvalidFileError(file.name);
    }

    const isOfficeDocument = Object.hasOwn(
      ZIP_REQUIRED_ENTRIES,
      expectedMimeType,
    );

    if (
      detectedType.mime !== expectedMimeType &&
      !(isOfficeDocument && detectedType.mime === "application/zip")
    ) {
      throw new AttachmentFileTypeMismatchError(file.name);
    }

    if (
      expectedMimeType === "application/zip" ||
      Object.hasOwn(ZIP_REQUIRED_ENTRIES, expectedMimeType)
    ) {
      zipInspector.inspect(
        buffer,
        file.name,
        ZIP_REQUIRED_ENTRIES[expectedMimeType],
      );
    }

    return {
      file,
      originalName: file.name,
      mimeType: expectedMimeType,
      size: file.size,
    };
  }

  async function validateFiles(files: File[]): Promise<ValidatedAttachment[]> {
    if (files.length > ATTACHMENT_LIMITS.maxFilesPerOperation) {
      throw new AttachmentTooManyFilesError(
        ATTACHMENT_LIMITS.maxFilesPerOperation,
      );
    }

    const validatedFiles = await Promise.all(
      files.map((file) => validateFile(file)),
    );

    const totalSize = validatedFiles.reduce(
      (total, file) => total + file.size,
      0,
    );

    if (totalSize > ATTACHMENT_LIMITS.maxTotalSize) {
      throw new AttachmentTotalSizeExceededError(
        ATTACHMENT_LIMITS.maxTotalSize,
      );
    }

    return validatedFiles;
  }

  return {
    validateFile,
    validateFiles,
  };
}
