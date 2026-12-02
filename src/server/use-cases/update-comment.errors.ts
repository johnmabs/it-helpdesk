export class UpdateCommentNotFoundError extends Error {
  constructor(commentId: string) {
    super(`Comment "${commentId}" was not found.`);
    this.name = "UpdateCommentNotFoundError";
  }
}

export class CommentUpdateForbiddenError extends Error {
  constructor() {
    super("You are not allowed to update this comment.");
    this.name = "CommentUpdateForbiddenError";
  }
}
