export class CategoryNameAlreadyExistsError extends Error {
  constructor() {
    super("A category with this name already exists.");
    this.name = "CategoryNameAlreadyExistsError";
  }
}

export class CategoryNotFoundError extends Error {
  constructor(id: string) {
    super(`Category with id "${id}" was not found.`);
    this.name = "CategoryNotFoundError";
  }
}

export class CategoryRepositoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "CategoryRepositoryError";
  }
}
