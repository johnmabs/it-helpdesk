import { describe, expect, it } from "vitest";

import {
  AttachmentFileEmptyError,
  AttachmentFileTooLargeError,
  AttachmentFileTypeMismatchError,
  AttachmentInvalidFileError,
  AttachmentTooManyFilesError,
  AttachmentTotalSizeExceededError,
  AttachmentUnsupportedTypeError,
} from "./attachment-validation.errors";

describe("attachment validation errors", () => {
  it("creates AttachmentFileEmptyError", () => {
    const error = new AttachmentFileEmptyError("document.pdf");

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AttachmentFileEmptyError");
    expect(error.message).toContain("document.pdf");
  });

  it("creates AttachmentFileTooLargeError", () => {
    const error = new AttachmentFileTooLargeError("document.pdf", 10_485_760);

    expect(error.name).toBe("AttachmentFileTooLargeError");
    expect(error.message).toContain("10485760");
  });

  it("creates AttachmentUnsupportedTypeError", () => {
    const error = new AttachmentUnsupportedTypeError("script.exe");

    expect(error.name).toBe("AttachmentUnsupportedTypeError");
    expect(error.message).toContain("script.exe");
  });

  it("creates AttachmentFileTypeMismatchError", () => {
    const error = new AttachmentFileTypeMismatchError("document.pdf");

    expect(error.name).toBe("AttachmentFileTypeMismatchError");
    expect(error.message).toContain("document.pdf");
  });

  it("creates AttachmentInvalidFileError", () => {
    const error = new AttachmentInvalidFileError("document.pdf");

    expect(error.name).toBe("AttachmentInvalidFileError");
    expect(error.message).toContain("document.pdf");
  });

  it("creates AttachmentTooManyFilesError", () => {
    const error = new AttachmentTooManyFilesError(5);

    expect(error.name).toBe("AttachmentTooManyFilesError");
    expect(error.message).toContain("5");
  });

  it("creates AttachmentTotalSizeExceededError", () => {
    const error = new AttachmentTotalSizeExceededError(52_428_800);

    expect(error.name).toBe("AttachmentTotalSizeExceededError");
    expect(error.message).toContain("52428800");
  });
});
