import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    user: prismaMocks,
  },
}));

import { Prisma } from "../../../generated/prisma/client";

import { userRepository, type UserProfile } from "./user.repository";
import {
  UserEmailAlreadyExistsError,
  UserNotFoundError,
} from "./user.repository.errors";

const userProfile: UserProfile = {
  id: "user-123",
  fullName: "John Doe",
  email: "john@example.com",
  phone: null,
  role: "USER",
  status: "PENDING",
  emailVerifiedAt: null,
  lastLoginAt: null,
  createdAt: new Date("2026-12-01T08:00:00.000Z"),
  updatedAt: new Date("2026-12-01T08:00:00.000Z"),
};

function prismaError(
  code: "P2002" | "P2025",
  target: string | string[] = ["email"],
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Prisma test error", {
    code,
    clientVersion: "7.10.1",
    meta: { target },
  });
}

describe("userRepository", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("findById", () => {
    it("returns a user profile without the password hash", async () => {
      prismaMocks.findUnique.mockResolvedValue(userProfile);

      const result = await userRepository.findById("user-123");

      expect(result).toEqual(userProfile);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { id: "user-123" },
        select: expect.not.objectContaining({
          passwordHash: true,
        }),
      });
    });

    it("returns null when the user does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(userRepository.findById("unknown")).resolves.toBeNull();
    });
  });

  describe("findForAuthenticationByEmail", () => {
    it("normalizes the email and selects the password hash", async () => {
      prismaMocks.findUnique.mockResolvedValue({
        ...userProfile,
        passwordHash: "hashed-password",
      });

      const result = await userRepository.findForAuthenticationByEmail(
        "  JOHN@EXAMPLE.COM  ",
      );

      expect(result?.passwordHash).toBe("hashed-password");
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { email: "john@example.com" },
        select: expect.objectContaining({
          passwordHash: true,
        }),
      });
    });
  });

  describe("create", () => {
    it("normalizes the email and applies initial account values", async () => {
      prismaMocks.create.mockResolvedValue(userProfile);

      await userRepository.create({
        fullName: "John Doe",
        email: " JOHN@EXAMPLE.COM ",
        role: "USER",
        passwordHash: "hashed-password",
      });

      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: {
          fullName: "John Doe",
          email: "john@example.com",
          role: "USER",
          phone: null,
          passwordHash: "hashed-password",
          status: "PENDING",
          emailVerifiedAt: null,
          lastLoginAt: null,
        },
        select: expect.not.objectContaining({
          passwordHash: true,
        }),
      });
    });

    it("translates duplicate email errors", async () => {
      prismaMocks.create.mockRejectedValue(prismaError("P2002"));

      await expect(
        userRepository.create({
          fullName: "John Doe",
          email: "john@example.com",
          role: "USER",
        }),
      ).rejects.toBeInstanceOf(UserEmailAlreadyExistsError);
    });

    it("wraps unrelated unique constraint errors as repository errors", async () => {
      prismaMocks.create.mockRejectedValue(
        prismaError("P2002", ["someOtherField"]),
      );

      await expect(
        userRepository.create({
          fullName: "John Doe",
          email: "john@example.com",
          role: "USER",
        }),
      ).rejects.toThrow("A user persistence operation failed.");
    });
  });

  describe("update", () => {
    it("normalizes the email and returns the updated profile", async () => {
      prismaMocks.update.mockResolvedValue(userProfile);

      const result = await userRepository.update("user-123", {
        email: "  NEW@EXAMPLE.COM ",
        fullName: "John Updated",
      });

      expect(result).toEqual(userProfile);
      expect(prismaMocks.update).toHaveBeenCalledWith({
        where: { id: "user-123" },
        data: {
          email: "new@example.com",
          fullName: "John Updated",
        },
        select: expect.not.objectContaining({
          passwordHash: true,
        }),
      });
    });

    it("rejects an update without any fields", async () => {
      await expect(userRepository.update("user-123", {})).rejects.toThrow(
        "At least one field must be provided for a user update.",
      );

      expect(prismaMocks.update).not.toHaveBeenCalled();
    });

    it("translates missing user errors", async () => {
      prismaMocks.update.mockRejectedValue(prismaError("P2025"));

      await expect(
        userRepository.update("unknown", {
          fullName: "John Updated",
        }),
      ).rejects.toBeInstanceOf(UserNotFoundError);
    });

    it("translates duplicate email errors", async () => {
      prismaMocks.update.mockRejectedValue(prismaError("P2002"));

      await expect(
        userRepository.update("user-123", {
          email: "existing@example.com",
        }),
      ).rejects.toBeInstanceOf(UserEmailAlreadyExistsError);
    });
  });
});
