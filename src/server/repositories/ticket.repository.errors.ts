export class TicketNotFoundError extends Error {
  constructor(id: string) {
    super(`Ticket with id "${id}" was not found.`);
    this.name = "TicketNotFoundError";
  }
}

export class TicketReferenceAlreadyExistsError extends Error {
  constructor() {
    super("A ticket with this reference already exists.");
    this.name = "TicketReferenceAlreadyExistsError";
  }
}

export class TicketRepositoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "TicketRepositoryError";
  }
}
