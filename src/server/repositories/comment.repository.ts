import "server-only";

import { Prisma } from "../../../generated/prisma/client";

import { prisma } from "@/lib/db/prisma";

import type { PrismaClientOrTransaction } from "./repository.types";

import {
  CommentNotFoundError,
  CommentRepositoryError,
} from "./comment.repository.errors";

export type CommentPersonSummary = {
  id: string;
  fullName: string;
};

export type CommentDetail = {
  id: string;
  ticketId: string;
  authorId: string;
  content: string;
  author: CommentPersonSummary;
  createdAt: Date;
  updatedAt: Date;
};

export type CreateCommentData = {
  ticketId: string;
  authorId: string;
  content: string;
};

const commentDetailSelect = {
  id: true,
  ticketId: true,
  authorId: true,
  content: true,
  author: {
    select: {
      id: true,
      fullName: true,
    },
  },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CommentSelect;

export type CommentDetailRecord = Prisma.CommentGetPayload<{
  select: typeof commentDetailSelect;
}>;

function mapPersistenceError(
  error: unknown,
  operation: "read" | "create" | "update" | "delete",
  id?: string,
): never {
  if (
    error instanceof CommentNotFoundError ||
    error instanceof CommentRepositoryError
  ) {
    throw error;
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025" &&
    (operation === "update" || operation === "delete")
  ) {
    throw new CommentNotFoundError(id ?? "unknown");
  }

  throw new CommentRepositoryError("A comment persistence operation failed.", {
    cause: error,
  });
}

export function createCommentRepository(
  client: PrismaClientOrTransaction = prisma,
) {
  return {
    async findById(id: string): Promise<CommentDetailRecord | null> {
      try {
        return await client.comment.findUnique({
          where: { id },
          select: commentDetailSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "read");
      }
    },

    async findManyByTicketId(ticketId: string): Promise<CommentDetailRecord[]> {
      try {
        return await client.comment.findMany({
          where: { ticketId },
          orderBy: { createdAt: "asc" },
          select: commentDetailSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "read");
      }
    },

    async create(data: CreateCommentData): Promise<CommentDetailRecord> {
      try {
        return await client.comment.create({
          data: {
            ticketId: data.ticketId,
            authorId: data.authorId,
            content: data.content,
          },
          select: commentDetailSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "create");
      }
    },

    async updateContent(
      id: string,
      content: string,
    ): Promise<CommentDetailRecord> {
      try {
        return await client.comment.update({
          where: { id },
          data: { content },
          select: commentDetailSelect,
        });
      } catch (error) {
        mapPersistenceError(error, "update", id);
      }
    },

    async delete(id: string): Promise<void> {
      try {
        await client.comment.delete({
          where: { id },
        });
      } catch (error) {
        mapPersistenceError(error, "delete", id);
      }
    },
  };
}

export const commentRepository = createCommentRepository();
