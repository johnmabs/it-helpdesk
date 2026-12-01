import "server-only";

import type { AccountStatus, UserRole } from "../../../generated/prisma/client";
import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "@/lib/db/prisma";

import {
  UserEmailAlreadyExistsError,
  UserNotFoundError,
  UserRepositoryError,
} from "./user.repository.errors";

export type UserProfile = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  status: AccountStatus;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type UserAuthenticationRecord = UserProfile & {
  passwordHash: string | null;
};

export type CreateUserData = {
  fullName: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  passwordHash?: string | null;
};

export type UpdateUserData = {
  fullName?: string;
  email?: string;
  phone?: string | null;
  passwordHash?: string | null;
  role?: UserRole;
  status?: AccountStatus;
  emailVerifiedAt?: Date | null;
  lastLoginAt?: Date | null;
};

const userProfileSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

const userAuthenticationSelect = {
  ...userProfileSelect,
  passwordHash: true,
} satisfies Prisma.UserSelect;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isEmailUniqueConstraint(
  error: Prisma.PrismaClientKnownRequestError,
): boolean {
  const emailTargets = ["email", "User_email_key", "User_email_lower_key"];
  const target = error.meta?.target;

  if (typeof target === "string") {
    return emailTargets.includes(target);
  }

  if (Array.isArray(target)) {
    return target.some(
      (item) => typeof item === "string" && emailTargets.includes(item),
    );
  }

  return false;
}

function mapPersistenceError(
  error: unknown,
  operation: "read" | "create" | "update",
): never {
  if (
    error instanceof UserEmailAlreadyExistsError ||
    error instanceof UserNotFoundError ||
    error instanceof UserRepositoryError
  ) {
    throw error;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (
      error.code === "P2002" &&
      (operation === "create" || operation === "update") &&
      isEmailUniqueConstraint(error)
    ) {
      throw new UserEmailAlreadyExistsError();
    }

    if (error.code === "P2025" && operation === "update") {
      throw new UserNotFoundError();
    }
  }

  throw new UserRepositoryError("A user persistence operation failed.", {
    cause: error,
  });
}

export const userRepository = {
  async findById(id: string): Promise<UserProfile | null> {
    try {
      return await prisma.user.findUnique({
        where: { id },
        select: userProfileSelect,
      });
    } catch (error) {
      mapPersistenceError(error, "read");
    }
  },

  async findForAuthenticationByEmail(
    email: string,
  ): Promise<UserAuthenticationRecord | null> {
    try {
      return await prisma.user.findUnique({
        where: { email: normalizeEmail(email) },
        select: userAuthenticationSelect,
      });
    } catch (error) {
      mapPersistenceError(error, "read");
    }
  },

  async create(data: CreateUserData): Promise<UserProfile> {
    try {
      return await prisma.user.create({
        data: {
          fullName: data.fullName,
          email: normalizeEmail(data.email),
          role: data.role,
          phone: data.phone ?? null,
          passwordHash: data.passwordHash ?? null,
          status: "PENDING",
          emailVerifiedAt: null,
          lastLoginAt: null,
        },
        select: userProfileSelect,
      });
    } catch (error) {
      mapPersistenceError(error, "create");
    }
  },

  async update(id: string, data: UpdateUserData): Promise<UserProfile> {
    const updateData: Prisma.UserUpdateInput = {};

    if (data.fullName !== undefined) {
      updateData.fullName = data.fullName;
    }

    if (data.email !== undefined) {
      updateData.email = normalizeEmail(data.email);
    }

    if (data.phone !== undefined) {
      updateData.phone = data.phone;
    }

    if (data.passwordHash !== undefined) {
      updateData.passwordHash = data.passwordHash;
    }

    if (data.role !== undefined) {
      updateData.role = data.role;
    }

    if (data.status !== undefined) {
      updateData.status = data.status;
    }

    if (data.emailVerifiedAt !== undefined) {
      updateData.emailVerifiedAt = data.emailVerifiedAt;
    }

    if (data.lastLoginAt !== undefined) {
      updateData.lastLoginAt = data.lastLoginAt;
    }

    if (Object.keys(updateData).length === 0) {
      throw new UserRepositoryError(
        "At least one field must be provided for a user update.",
      );
    }

    try {
      return await prisma.user.update({
        where: { id },
        data: updateData,
        select: userProfileSelect,
      });
    } catch (error) {
      mapPersistenceError(error, "update");
    }
  },
};
