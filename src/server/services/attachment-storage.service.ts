import "server-only";

export interface AttachmentStorageService {
  /**
   * Deletes a file from the configured storage provider.
   *
   * Deleting a non-existent file must be treated as a successful operation.
   * Throws when the file cannot be deleted.
   */
  delete(storageKey: string): Promise<void>;
}
