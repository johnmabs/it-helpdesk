import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    category: prismaMocks,
  },
}));

import { Prisma } from "../../../generated/prisma/client";

import {
  categoryRepository,
  type CategoryProfile,
} from "./category.repository";
import {
  CategoryNameAlreadyExistsError,
  CategoryNotFoundError,
} from "./category.repository.errors";

const categoryProfile: CategoryProfile = {
  id: "category-123",
  name: "Réseau",
  description: "Problèmes réseau",
  isActive: true,
  createdAt: new Date("2026-12-01T08:00:00.000Z"),
  updatedAt: new Date("2026-12-01T08:00:00.000Z"),
};

function prismaError(
  code: "P2002" | "P2025",
  target: string | string[] = ["name"],
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Prisma test error", {
    code,
    clientVersion: "7.10.1",
    meta: { target },
  });
}

describe("categoryRepository", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("findById", () => {
    it("returns a category profile", async () => {
      prismaMocks.findUnique.mockResolvedValue(categoryProfile);

      const result = await categoryRepository.findById("category-123");

      expect(result).toEqual(categoryProfile);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { id: "category-123" },
        select: expect.objectContaining({
          id: true,
          name: true,
          description: true,
          isActive: true,
        }),
      });
    });

    it("returns null when the category does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(categoryRepository.findById("unknown")).resolves.toBeNull();
    });
  });

  describe("findByName", () => {
    it("normalizes whitespace and performs a case-insensitive search", async () => {
      prismaMocks.findFirst.mockResolvedValue(categoryProfile);

      const result = await categoryRepository.findByName("  RÉSEAU  ");

      expect(result).toEqual(categoryProfile);
      expect(prismaMocks.findFirst).toHaveBeenCalledWith({
        where: {
          name: {
            equals: "RÉSEAU",
            mode: "insensitive",
          },
        },
        select: expect.any(Object),
      });
    });

    it("returns null when the category does not exist", async () => {
      prismaMocks.findFirst.mockResolvedValue(null);

      await expect(
        categoryRepository.findByName("Inconnu"),
      ).resolves.toBeNull();
    });
  });

  describe("findActive", () => {
    it("returns only active categories sorted by name", async () => {
      prismaMocks.findMany.mockResolvedValue([categoryProfile]);

      const result = await categoryRepository.findActive();

      expect(result).toEqual([categoryProfile]);
      expect(prismaMocks.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: expect.any(Object),
      });
    });
  });

  describe("create", () => {
    it("normalizes the name and applies initial values", async () => {
      prismaMocks.create.mockResolvedValue(categoryProfile);

      await categoryRepository.create({
        name: "  Réseau  ",
        description: "Problèmes réseau",
      });

      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: {
          name: "Réseau",
          description: "Problèmes réseau",
          isActive: true,
        },
        select: expect.any(Object),
      });
    });

    it("translates duplicate category name errors", async () => {
      prismaMocks.create.mockRejectedValue(
        prismaError("P2002", ["Category_name_normalized_key"]),
      );

      await expect(
        categoryRepository.create({ name: "Réseau" }),
      ).rejects.toBeInstanceOf(CategoryNameAlreadyExistsError);
    });

    it("wraps unrelated unique constraint errors", async () => {
      prismaMocks.create.mockRejectedValue(
        prismaError("P2002", ["someOtherField"]),
      );

      await expect(
        categoryRepository.create({ name: "Réseau" }),
      ).rejects.toThrow("A category persistence operation failed.");
    });
  });

  describe("update", () => {
    it("normalizes the name and updates only provided fields", async () => {
      prismaMocks.update.mockResolvedValue(categoryProfile);

      const result = await categoryRepository.update("category-123", {
        name: "  RÉSEAU ",
        description: "Description mise à jour",
      });

      expect(result).toEqual(categoryProfile);
      expect(prismaMocks.update).toHaveBeenCalledWith({
        where: { id: "category-123" },
        data: {
          name: "RÉSEAU",
          description: "Description mise à jour",
        },
        select: expect.any(Object),
      });
    });

    it("allows clearing the description with null", async () => {
      prismaMocks.update.mockResolvedValue({
        ...categoryProfile,
        description: null,
      });

      await categoryRepository.update("category-123", {
        description: null,
      });

      expect(prismaMocks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { description: null },
        }),
      );
    });

    it("rejects an update without any fields", async () => {
      await expect(
        categoryRepository.update("category-123", {}),
      ).rejects.toThrow(
        "At least one field must be provided for a category update.",
      );

      expect(prismaMocks.update).not.toHaveBeenCalled();
    });

    it("translates missing category errors", async () => {
      prismaMocks.update.mockRejectedValue(prismaError("P2025"));

      await expect(
        categoryRepository.update("unknown", { name: "Réseau" }),
      ).rejects.toBeInstanceOf(CategoryNotFoundError);
    });

    it("translates duplicate category name errors", async () => {
      prismaMocks.update.mockRejectedValue(
        prismaError("P2002", ["Category_name_normalized_key"]),
      );

      await expect(
        categoryRepository.update("category-123", {
          name: "Support",
        }),
      ).rejects.toBeInstanceOf(CategoryNameAlreadyExistsError);
    });
  });

  describe("deactivate", () => {
    it("deactivates an active category", async () => {
      prismaMocks.findUnique.mockResolvedValue(categoryProfile);
      prismaMocks.update.mockResolvedValue({
        ...categoryProfile,
        isActive: false,
      });

      const result = await categoryRepository.deactivate("category-123");

      expect(result.isActive).toBe(false);
      expect(prismaMocks.update).toHaveBeenCalledWith({
        where: { id: "category-123" },
        data: { isActive: false },
        select: expect.any(Object),
      });
    });

    it("returns an already inactive category without updating it", async () => {
      const inactiveCategory = {
        ...categoryProfile,
        isActive: false,
      };

      prismaMocks.findUnique.mockResolvedValue(inactiveCategory);

      const result = await categoryRepository.deactivate("category-123");

      expect(result).toEqual(inactiveCategory);
      expect(prismaMocks.update).not.toHaveBeenCalled();
    });

    it("throws CategoryNotFoundError when the category does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        categoryRepository.deactivate("unknown"),
      ).rejects.toBeInstanceOf(CategoryNotFoundError);

      expect(prismaMocks.update).not.toHaveBeenCalled();
    });
  });
});
