export class CreateCommentTicketNotFoundError extends Error {
  constructor(ticketId: string) {
    super(`Ticket "${ticketId}" was not found.`);
    this.name = "CreateCommentTicketNotFoundError";
  }
}

export class CommentCreationForbiddenError extends Error {
  constructor() {
    super("You are not allowed to comment on this ticket.");
    this.name = "CommentCreationForbiddenError";
  }
}

export class TicketCommentsClosedError extends Error {
  constructor() {
    super("Comments are not allowed on closed or cancelled tickets.");
    this.name = "TicketCommentsClosedError";
  }
}

export class CommentContentInvalidError extends Error {
  constructor() {
    super("Comment content cannot be empty.");
    this.name = "CommentContentInvalidError";
  }
}

export class CommentAttachmentsUnavailableError extends Error {
  constructor(expected: number, attached: number) {
    super(
      `Expected ${expected} attachments to be associated, but only ${attached} were attached.`,
    );
    this.name = "CommentAttachmentsUnavailableError";
  }
}
