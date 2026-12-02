import "server-only";

export type AttachmentStorageDeleteOptions = {
  signal: AbortSignal;
};

export interface AttachmentStorageService {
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
