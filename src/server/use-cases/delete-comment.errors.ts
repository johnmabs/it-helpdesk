export class DeleteCommentNotFoundError extends Error {
  constructor(commentId: string) {
    super(`Comment "${commentId}" was not found.`);
    this.name = "DeleteCommentNotFoundError";
  }
}

export class CommentDeletionForbiddenError extends Error {
  constructor() {
    super("You are not allowed to delete this comment.");
    this.name = "CommentDeletionForbiddenError";
  }
}
