import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

export interface ErrorDetail {
  field: string;
  issue: string;
}

export interface StandardErrorResponse {
  status: 'error';
  statusCode: number;
  error: string;
  message: string;
  details: ErrorDetail[];
  timestamp: string;
}

const STATUS_ERROR_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'VALIDATION_ERROR',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

const DEFAULT_NEST_ERROR_TEXT = new Set([
  'Bad Request',
  'Unauthorized',
  'Forbidden',
  'Not Found',
  'Conflict',
  'Payload Too Large',
  'Unprocessable Entity',
  'Too Many Requests',
  'Internal Server Error',
  'Service Unavailable',
]);

function formatWibTimestamp(date: Date = new Date()): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const pad = (value: number): string => String(value).padStart(2, '0');

  return (
    `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())}` +
    `T${pad(wib.getUTCHours())}:${pad(wib.getUTCMinutes())}:${pad(wib.getUTCSeconds())}+07:00`
  );
}

function normalizeFieldPath(rawField: string): string {
  return rawField.replace(/\.(\d+)(?=\.|$)/g, '[$1]');
}

function parseValidationMessage(rawMessage: string): ErrorDetail {
  const trimmed = rawMessage.trim();
  const nonWhitelistedMatch = /^property\s+([^\s]+)\s+(.+)$/i.exec(trimmed);
  if (nonWhitelistedMatch) {
    return {
      field: normalizeFieldPath(nonWhitelistedMatch[1]),
      issue: trimmed,
    };
  }

  const firstSpace = trimmed.indexOf(' ');
  if (firstSpace > 0) {
    const candidateField = trimmed.slice(0, firstSpace);
    const issue = trimmed.slice(firstSpace + 1).trim();
    if (/^[a-zA-Z0-9_.\[\]-]+$/.test(candidateField) && issue.length > 0) {
      return {
        field: normalizeFieldPath(candidateField),
        issue,
      };
    }
  }

  return {
    field: 'payload',
    issue: trimmed,
  };
}

function isErrorDetail(value: unknown): value is ErrorDetail {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return typeof record.field === 'string' && typeof record.issue === 'string';
}

function extractPrismaTargetFields(meta: Record<string, unknown> | undefined): string[] {
  if (!meta) return [];
  const target = meta.target;
  if (Array.isArray(target)) {
    return target.filter((t): t is string => typeof t === 'string');
  }
  if (typeof target === 'string' && target.length > 0) {
    return [target];
  }
  if (typeof meta.field_name === 'string' && meta.field_name.length > 0) {
    return [meta.field_name];
  }
  return [];
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = STATUS_ERROR_CODES[statusCode] ?? 'INTERNAL_SERVER_ERROR';
    let message = 'Terjadi kesalahan internal pada server';
    let details: ErrorDetail[] = [];

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      error = STATUS_ERROR_CODES[statusCode] ?? 'INTERNAL_SERVER_ERROR';
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const body = exceptionResponse as Record<string, unknown>;

        if (Array.isArray(body.details)) {
          details = body.details.filter(isErrorDetail);
        }

        if (Array.isArray(body.message)) {
          const messages = body.message.filter((item): item is string => typeof item === 'string');
          if (details.length === 0) {
            details = messages.map(parseValidationMessage);
          }
          error = 'VALIDATION_ERROR';
          message = 'Data permintaan gagal divalidasi';
        } else if (typeof body.message === 'string') {
          message = body.message;
        } else {
          message = exception.message;
        }

        if (
          error !== 'VALIDATION_ERROR' &&
          typeof body.error === 'string' &&
          body.error.trim().length > 0 &&
          !DEFAULT_NEST_ERROR_TEXT.has(body.error.trim())
        ) {
          error = body.error.trim().toUpperCase().replace(/\s+/g, '_');
        }
      } else {
        message = exception.message;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const meta = exception.meta as Record<string, unknown> | undefined;
      const fields = extractPrismaTargetFields(meta);

      if (exception.code === 'P2002') {
        statusCode = HttpStatus.CONFLICT;
        error = 'CONFLICT';
        message = 'Data duplikat terdeteksi (melanggar batasan keunikan).';
        details =
          fields.length > 0
            ? fields.map((field) => ({
                field,
                issue: `Nilai pada ${field} sudah terdaftar`,
              }))
            : [{ field: 'nik', issue: 'Nilai sudah terdaftar pada sistem' }];
      } else if (exception.code === 'P2003') {
        statusCode = HttpStatus.BAD_REQUEST;
        error = 'BAD_REQUEST';
        message = 'Referensi data terkait tidak valid atau tidak ditemukan.';
        details = fields.map((field) => ({
          field,
          issue: 'Referensi foreign key tidak ditemukan',
        }));
      } else if (exception.code === 'P2025') {
        statusCode = HttpStatus.NOT_FOUND;
        error = 'NOT_FOUND';
        message = 'Data yang diminta tidak ditemukan.';
      } else {
        this.logger.error(`Prisma error ${exception.code}: ${exception.message}`, exception.stack);
      }
    } else if (
      exception instanceof Error &&
      (exception as Error & { code?: string }).code === 'LIMIT_FILE_SIZE'
    ) {
      statusCode = HttpStatus.PAYLOAD_TOO_LARGE;
      error = 'PAYLOAD_TOO_LARGE';
      message = 'Ukuran dokumen melebihi batas maksimal 5 MB.';
      details = [{ field: 'file', issue: 'Ukuran file maksimal 5 MB' }];
    } else if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
    } else {
      this.logger.error('Unhandled non-Error exception', String(exception));
    }

    const payload: StandardErrorResponse = {
      status: 'error',
      statusCode,
      error,
      message,
      details,
      timestamp: formatWibTimestamp(),
    };

    response.status(statusCode).json(payload);
  }
}
