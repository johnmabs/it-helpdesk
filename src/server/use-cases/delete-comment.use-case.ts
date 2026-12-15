import "server-only";

import { createTicketRepository } from "@/server/repositories/ticket.repository";
import {
  ticketAuthorizationService,
  type TicketActor,
} from "@/server/services/ticket-authorization.service";
import { createAttachmentRepository } from "@/server/repositories/attachment.repository";
import { createCommentRepository } from "@/server/repositories/comment.repository";
import { createCommentRevisionRepository } from "@/server/repositories/comment-revision.repository";
import { createFileDeletionJobRepository } from "@/server/repositories/file-deletion-job.repository";
import type { PrismaClientOrTransaction } from "@/server/repositories/repository.types";

import {
  CommentDeletionForbiddenError,
  DeleteCommentNotFoundError,
} from "./delete-comment.errors";

export type DeleteCommentInput = {
  commentId: string;
  actor: TicketActor;
};

export type DeleteCommentTransaction = <T>(
  callback: (tx: PrismaClientOrTransaction) => Promise<T>,
) => Promise<T>;

type DeleteCommentUseCaseOptions = {
  transaction: DeleteCommentTransaction;
};

export function createDeleteCommentUseCase({
  transaction,
}: DeleteCommentUseCaseOptions) {
  return async function deleteComment(
    input: DeleteCommentInput,
  ): Promise<void> {
    await transaction(async (tx) => {
      const tickets = createTicketRepository(tx);
      const comments = createCommentRepository(tx);
      const revisions = createCommentRevisionRepository(tx);
      const attachments = createAttachmentRepository(tx);
      const deletionJobs = createFileDeletionJobRepository(tx);

      const comment = await comments.findById(input.commentId);

      if (!comment) {
        throw new DeleteCommentNotFoundError(input.commentId);
      }

      const isAuthor = comment.authorId === input.actor.id;
      const isAdmin = input.actor.role === "ADMIN";

      if (!isAuthor && !isAdmin) {
        throw new CommentDeletionForbiddenError();
      }

      const ticket = await tickets.findAccessContextById(comment.ticketId);

      if (
        !ticket ||
        !ticketAuthorizationService.canParticipate(input.actor, ticket)
      ) {
        throw new CommentDeletionForbiddenError();
      }

      const commentAttachments = await attachments.findManyByCommentId(
        comment.id,
      );

      const storageKeys = commentAttachments.map(
        (attachment) => attachment.storageKey,
      );

      if (storageKeys.length > 0) {
        await deletionJobs.createMany(storageKeys);
      }

      await attachments.deleteManyByCommentId(comment.id);
      await revisions.deleteManyByCommentId(comment.id);
      await comments.delete(comment.id);
    });
  };
}
