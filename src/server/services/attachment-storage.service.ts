import "server-only";

export type AttachmentStorageWriteOptions = {
  contentType: string;
  signal: AbortSignal;
};

export type AttachmentStorageDeleteOptions = {
  signal: AbortSignal;
};

export interface AttachmentStorageService {
  /**
   * Writes a file to the configured storage provider.
   *
   * The storage key must identify the physical file independently
   * of its original filename.
   *
   * Throws when the file cannot be written.
   */
  write(
    storageKey: string,
    content: Uint8Array,
    options: AttachmentStorageWriteOptions,
  ): Promise<void>;

  /**
   * Deletes a file from the configured storage provider.
   *
   * Deleting a non-existent file must be treated as a successful operation.
   * The implementation must honor the abort signal and stop the deletion
   * operation when the signal is aborted.
   *
   * Throws when the file cannot be deleted.
   */
  delete(
    storageKey: string,
    options: AttachmentStorageDeleteOptions,
  ): Promise<void>;
}
