import "server-only";

import { createCommentRepository } from "@/server/repositories/comment.repository";
import { createCommentRevisionRepository } from "@/server/repositories/comment-revision.repository";
import { createTicketRepository } from "@/server/repositories/ticket.repository";
import type { PrismaClientOrTransaction } from "@/server/repositories/repository.types";
import {
  ticketAuthorizationService,
  type TicketActor,
} from "@/server/services/ticket-authorization.service";

import {
  CommentUpdateForbiddenError,
  UpdateCommentNotFoundError,
} from "./update-comment.errors";

export type UpdateCommentInput = {
  commentId: string;
  actor: TicketActor;
  content: string;
};

export type UpdateCommentTransaction = <T>(
  callback: (tx: PrismaClientOrTransaction) => Promise<T>,
) => Promise<T>;

type UpdateCommentUseCaseOptions = {
  transaction: UpdateCommentTransaction;
};

export function createUpdateCommentUseCase({
  transaction,
}: UpdateCommentUseCaseOptions) {
  return async function updateComment(input: UpdateCommentInput) {
    return transaction(async (tx) => {
      const comments = createCommentRepository(tx);
      const revisions = createCommentRevisionRepository(tx);
      const tickets = createTicketRepository(tx);

      const comment = await comments.findById(input.commentId);

      if (!comment) {
        throw new UpdateCommentNotFoundError(input.commentId);
      }

      if (comment.authorId !== input.actor.id) {
        throw new CommentUpdateForbiddenError();
      }

      const ticket = await tickets.findAccessContextById(comment.ticketId);

      if (
        !ticket ||
        !ticketAuthorizationService.canParticipate(input.actor, ticket)
      ) {
        throw new CommentUpdateForbiddenError();
      }

      if (comment.content === input.content) {
        return comment;
      }

      await revisions.create({
        commentId: comment.id,
        content: comment.content,
      });

      return comments.updateContent(comment.id, input.content);
    });
  };
}
