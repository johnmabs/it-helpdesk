export class AttachmentNotFoundError extends Error {
  constructor(id: string) {
    super(`Attachment with id "${id}" was not found.`);
    this.name = "AttachmentNotFoundError";
  }
}

export class AttachmentStorageKeyAlreadyExistsError extends Error {
  constructor() {
    super("An attachment with this storage key already exists.");
    this.name = "AttachmentStorageKeyAlreadyExistsError";
  }
}

export class AttachmentRepositoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AttachmentRepositoryError";
  }
}
