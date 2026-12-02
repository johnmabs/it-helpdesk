export class CommentNotFoundError extends Error {
  constructor(id: string) {
    super(`Comment with id "${id}" was not found.`);
    this.name = "CommentNotFoundError";
  }
}

export class CommentRepositoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "CommentRepositoryError";
  }
}
