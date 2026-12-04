export class ListTicketCommentsTicketNotFoundError extends Error {
  constructor(ticketId: string) {
    super(`Ticket "${ticketId}" was not found.`);
    this.name = "ListTicketCommentsTicketNotFoundError";
  }
}

export class CommentListingForbiddenError extends Error {
  constructor() {
    super("You are not allowed to view comments on this ticket.");
    this.name = "CommentListingForbiddenError";
  }
}
