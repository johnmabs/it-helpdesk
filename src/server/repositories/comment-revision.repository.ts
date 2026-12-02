import "server-only";

import { Prisma } from "../../../generated/prisma/client";

import { prisma } from "@/lib/db/prisma";

import type { PrismaClientOrTransaction } from "./repository.types";

import { CommentRevisionRepositoryError } from "./comment-revision.repository.errors";

export type CreateCommentRevisionData = {
  commentId: string;
  content: string;
};

const commentRevisionSelect = {
  id: true,
  commentId: true,
  content: true,
  createdAt: true,
} satisfies Prisma.CommentRevisionSelect;

export type CommentRevisionRecord = Prisma.CommentRevisionGetPayload<{
  select: typeof commentRevisionSelect;
}>;

function mapPersistenceError(error: unknown): never {
  if (error instanceof CommentRevisionRepositoryError) {
    throw error;
  }

  throw new CommentRevisionRepositoryError(
    "A comment revision persistence operation failed.",
    { cause: error },
  );
}

export function createCommentRevisionRepository(
  client: PrismaClientOrTransaction = prisma,
) {
  return {
    async findManyByCommentId(
      commentId: string,
    ): Promise<CommentRevisionRecord[]> {
      try {
        return await client.commentRevision.findMany({
          where: { commentId },
          orderBy: { createdAt: "asc" },
          select: commentRevisionSelect,
        });
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async create(
      data: CreateCommentRevisionData,
    ): Promise<CommentRevisionRecord> {
      try {
        return await client.commentRevision.create({
          data: {
            commentId: data.commentId,
            content: data.content,
          },
          select: commentRevisionSelect,
        });
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async deleteManyByCommentId(commentId: string): Promise<number> {
      try {
        const result = await client.commentRevision.deleteMany({
          where: { commentId },
        });

        return result.count;
      } catch (error) {
        mapPersistenceError(error);
      }
    },
  };
}

export const commentRevisionRepository = createCommentRevisionRepository();
