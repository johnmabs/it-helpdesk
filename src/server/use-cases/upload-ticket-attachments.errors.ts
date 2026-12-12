export class UploadTicketAttachmentsTicketNotFoundError extends Error {
  constructor(ticketId: string) {
    super(`Ticket "${ticketId}" was not found.`);
    this.name = "UploadTicketAttachmentsTicketNotFoundError";
  }
}

export class UploadTicketAttachmentsForbiddenError extends Error {
  constructor() {
    super("You are not allowed to upload attachments to this ticket.");
    this.name = "UploadTicketAttachmentsForbiddenError";
  }
}

export class UploadTicketAttachmentsTicketClosedError extends Error {
  constructor() {
    super("Attachments cannot be uploaded to closed or cancelled tickets.");
    this.name = "UploadTicketAttachmentsTicketClosedError";
  }
}
