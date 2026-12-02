export class CommentRevisionRepositoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "CommentRevisionRepositoryError";
  }
}
