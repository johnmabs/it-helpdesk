import "server-only";

import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "@/lib/db/prisma";

import {
  CategoryNameAlreadyExistsError,
  CategoryNotFoundError,
  CategoryRepositoryError,
} from "./category.repository.errors";

export type CategoryProfile = {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type CreateCategoryData = {
  name: string;
  description?: string | null;
};

export type UpdateCategoryData = {
  name?: string;
  description?: string | null;
};

const categoryProfileSelect = {
  id: true,
  name: true,
  description: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CategorySelect;

function normalizeName(name: string): string {
  return name.trim();
}

function isNameUniqueConstraint(
  error: Prisma.PrismaClientKnownRequestError,
): boolean {
  const nameTargets = [
    "name",
    "Category_name_key",
    "Category_name_normalized_key",
  ];

  const target = error.meta?.target;

  if (typeof target === "string") {
    return nameTargets.includes(target);
  }

  if (Array.isArray(target)) {
    return target.some(
      (item) => typeof item === "string" && nameTargets.includes(item),
    );
  }

  return false;
}

function mapPersistenceError(
  error: unknown,
  operation: "read" | "create" | "update",
  id?: string,
): never {
  if (
    error instanceof CategoryNameAlreadyExistsError ||
    error instanceof CategoryNotFoundError ||
    error instanceof CategoryRepositoryError
  ) {
    throw error;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (
      error.code === "P2002" &&
      (operation === "create" || operation === "update") &&
      isNameUniqueConstraint(error)
    ) {
      throw new CategoryNameAlreadyExistsError();
    }

    if (error.code === "P2025" && operation === "update") {
      throw new CategoryNotFoundError(id ?? "unknown");
    }
  }

  throw new CategoryRepositoryError(
    "A category persistence operation failed.",
    { cause: error },
  );
}

export const categoryRepository = {
  async findById(id: string): Promise<CategoryProfile | null> {
    try {
      return await prisma.category.findUnique({
        where: { id },
        select: categoryProfileSelect,
      });
    } catch (error) {
      mapPersistenceError(error, "read");
    }
  },

  async findByName(name: string): Promise<CategoryProfile | null> {
    try {
      return await prisma.category.findFirst({
        where: {
          name: {
            equals: normalizeName(name),
            mode: "insensitive",
          },
        },
        select: categoryProfileSelect,
      });
    } catch (error) {
      mapPersistenceError(error, "read");
    }
  },

  async findActive(): Promise<CategoryProfile[]> {
    try {
      return await prisma.category.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: categoryProfileSelect,
      });
    } catch (error) {
      mapPersistenceError(error, "read");
    }
  },

  async create(data: CreateCategoryData): Promise<CategoryProfile> {
    try {
      return await prisma.category.create({
        data: {
          name: normalizeName(data.name),
          description: data.description ?? null,
          isActive: true,
        },
        select: categoryProfileSelect,
      });
    } catch (error) {
      mapPersistenceError(error, "create");
    }
  },

  async update(id: string, data: UpdateCategoryData): Promise<CategoryProfile> {
    const updateData: Prisma.CategoryUpdateInput = {};

    if (data.name !== undefined) {
      updateData.name = normalizeName(data.name);
    }

    if (data.description !== undefined) {
      updateData.description = data.description;
    }

    if (Object.keys(updateData).length === 0) {
      throw new CategoryRepositoryError(
        "At least one field must be provided for a category update.",
      );
    }

    try {
      return await prisma.category.update({
        where: { id },
        data: updateData,
        select: categoryProfileSelect,
      });
    } catch (error) {
      mapPersistenceError(error, "update", id);
    }
  },

  async deactivate(id: string): Promise<CategoryProfile> {
    try {
      const category = await prisma.category.findUnique({
        where: { id },
        select: categoryProfileSelect,
      });

      if (!category) {
        throw new CategoryNotFoundError(id);
      }

      if (!category.isActive) {
        return category;
      }

      return await prisma.category.update({
        where: { id },
        data: { isActive: false },
        select: categoryProfileSelect,
      });
    } catch (error) {
      mapPersistenceError(error, "update", id);
    }
  },
};
