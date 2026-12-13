export class AccountTokenRepositoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AccountTokenRepositoryError";
  }
}
