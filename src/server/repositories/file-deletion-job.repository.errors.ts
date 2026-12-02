export class FileDeletionJobNotFoundError extends Error {
  constructor(id: string) {
    super(`File deletion job with id "${id}" was not found.`);
    this.name = "FileDeletionJobNotFoundError";
  }
}

export class FileDeletionJobLockError extends Error {
  constructor(id: string, workerId: string) {
    super(
      `Worker "${workerId}" does not own the lock for file deletion job "${id}".`,
    );
    this.name = "FileDeletionJobLockError";
  }
}

export class FileDeletionJobRepositoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "FileDeletionJobRepositoryError";
  }
}
