import "server-only";

import type { UserRole } from "../../../generated/prisma/client";

import { createCommentRepository } from "@/server/repositories/comment.repository";
import { createCommentRevisionRepository } from "@/server/repositories/comment-revision.repository";
import { createTicketRepository } from "@/server/repositories/ticket.repository";
import type { PrismaClientOrTransaction } from "@/server/repositories/repository.types";

import {
  CommentRevisionListingForbiddenError,
  ListCommentRevisionsCommentNotFoundError,
  ListCommentRevisionsTicketNotFoundError,
} from "./list-comment-revisions.errors";

export type ListCommentRevisionsInput = {
  commentId: string;
  actor: {
    id: string;
    role: UserRole;
  };
};

export type CommentRevisionItem = {
  id: string;
  commentId: string;
  content: string;
  createdAt: Date;
};

export type ListCommentRevisionsTransaction = <T>(
  callback: (tx: PrismaClientOrTransaction) => Promise<T>,
) => Promise<T>;

type ListCommentRevisionsUseCaseOptions = {
  transaction: ListCommentRevisionsTransaction;
};

export function createListCommentRevisionsUseCase({
  transaction,
}: ListCommentRevisionsUseCaseOptions) {
  return async function listCommentRevisions(
    input: ListCommentRevisionsInput,
  ): Promise<CommentRevisionItem[]> {
    return transaction(async (tx) => {
      const comments = createCommentRepository(tx);
      const tickets = createTicketRepository(tx);
      const revisions = createCommentRevisionRepository(tx);

      const comment = await comments.findById(input.commentId);

      if (!comment) {
        throw new ListCommentRevisionsCommentNotFoundError(input.commentId);
      }

      const ticket = await tickets.findById(comment.ticketId);

      if (!ticket) {
        throw new ListCommentRevisionsTicketNotFoundError(comment.ticketId);
      }

      const isRequester =
        input.actor.role === "USER" && ticket.requesterId === input.actor.id;

      const canView =
        input.actor.role === "TECHNICIAN" ||
        input.actor.role === "ADMIN" ||
        isRequester;

      if (!canView) {
        throw new CommentRevisionListingForbiddenError();
      }

      const revisionRecords = await revisions.findManyByCommentId(comment.id);

      return revisionRecords.map((revision) => ({
        id: revision.id,
        commentId: revision.commentId,
        content: revision.content,
        createdAt: revision.createdAt,
      }));
    });
  };
}
