export class SecurityLogRepositoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SecurityLogRepositoryError";
  }
}
