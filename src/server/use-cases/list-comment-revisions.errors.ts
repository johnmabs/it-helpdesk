export class ListCommentRevisionsCommentNotFoundError extends Error {
  constructor(commentId: string) {
    super(`Comment "${commentId}" was not found.`);
    this.name = "ListCommentRevisionsCommentNotFoundError";
  }
}

export class ListCommentRevisionsTicketNotFoundError extends Error {
  constructor(ticketId: string) {
    super(`Ticket "${ticketId}" was not found.`);
    this.name = "ListCommentRevisionsTicketNotFoundError";
  }
}

export class CommentRevisionListingForbiddenError extends Error {
  constructor() {
    super("You are not allowed to view revisions of this comment.");
    this.name = "CommentRevisionListingForbiddenError";
  }
}
