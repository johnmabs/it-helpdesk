export class SessionNotFoundError extends Error {
  constructor() {
    super("The requested session does not exist.");
    this.name = "SessionNotFoundError";
  }
}

export class SessionRepositoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SessionRepositoryError";
  }
}
