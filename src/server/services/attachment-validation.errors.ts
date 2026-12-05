export class AttachmentFileEmptyError extends Error {
  constructor(fileName: string) {
    super(`Attachment file "${fileName}" is empty.`);
    this.name = "AttachmentFileEmptyError";
  }
}

export class AttachmentFileTooLargeError extends Error {
  constructor(fileName: string, maxSize: number) {
    super(
      `Attachment file "${fileName}" exceeds the maximum size of ${maxSize} bytes.`,
    );
    this.name = "AttachmentFileTooLargeError";
  }
}

export class AttachmentUnsupportedTypeError extends Error {
  constructor(fileName: string) {
    super(`Attachment file "${fileName}" has an unsupported type.`);
    this.name = "AttachmentUnsupportedTypeError";
  }
}

export class AttachmentFileTypeMismatchError extends Error {
  constructor(fileName: string) {
    super(
      `Attachment file "${fileName}" has an inconsistent extension and content.`,
    );
    this.name = "AttachmentFileTypeMismatchError";
  }
}

export class AttachmentInvalidFileError extends Error {
  constructor(fileName: string) {
    super(`Attachment file "${fileName}" is invalid or corrupted.`);
    this.name = "AttachmentInvalidFileError";
  }
}

export class AttachmentTooManyFilesError extends Error {
  constructor(maxFiles: number) {
    super(`An upload operation cannot contain more than ${maxFiles} files.`);
    this.name = "AttachmentTooManyFilesError";
  }
}

export class AttachmentTotalSizeExceededError extends Error {
  constructor(maxSize: number) {
    super(`The total attachment size exceeds ${maxSize} bytes.`);
    this.name = "AttachmentTotalSizeExceededError";
  }
}
