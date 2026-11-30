import { HttpException } from '@nestjs/common';

export function throwApiError(
  ExceptionClass: new (objectOrError?: string | object) => HttpException,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): never {
  const payload: Record<string, unknown> = {
    code,
    message,
  };

  if (details !== undefined) {
    payload.details = details;
  }

  throw new ExceptionClass(payload);
}
