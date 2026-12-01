export class UserEmailAlreadyExistsError extends Error {
  constructor() {
    super("An account with this email address already exists.");
    this.name = "UserEmailAlreadyExistsError";
  }
}

export class UserNotFoundError extends Error {
  constructor() {
    super("The requested user does not exist.");
    this.name = "UserNotFoundError";
  }
}

export class UserRepositoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "UserRepositoryError";
  }
}
