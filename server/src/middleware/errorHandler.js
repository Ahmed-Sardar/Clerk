import { ZodError } from 'zod';
import mongoose from 'mongoose';
import multer from 'multer';
import { AppError } from '../utils/AppError.js';
import { sendError } from '../utils/apiResponse.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export const notFound = (req, _res, next) => {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} was not found.`));
};

const formatZodIssues = (error) =>
  error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }));

export const errorHandler = (error, req, res, _next) => {
  let status = error.statusCode || 500;
  let code = error.code || 'INTERNAL_ERROR';
  let message = error.message || 'Something went wrong.';
  let details = error.details;

  if (error instanceof mongoose.Error.VersionError) {
    status = 409;
    code = 'STALE_INVOICE';
    message = 'Invoice changed. Reload it before saving or reviewing.';
  } else if (error instanceof ZodError) {
    status = 422;
    code = 'VALIDATION_ERROR';
    message = 'The submitted data is invalid.';
    details = formatZodIssues(error);
  } else if (error instanceof mongoose.Error.ValidationError) {
    status = 422;
    code = 'VALIDATION_ERROR';
    message = 'The submitted data is invalid.';
    details = Object.values(error.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
  } else if (error instanceof mongoose.Error.CastError) {
    status = 400;
    code = 'INVALID_ID';
    message = 'The provided identifier is not valid.';
  } else if (error?.code === 11000) {
    status = 409;
    code = 'DUPLICATE_KEY';
    if (error.message && error.message.includes('unique_approved_invoice')) {
      message =
        'This invoice was already approved. A second approval with the same vendor, invoice number, amount and date is blocked.';
      code = 'DUPLICATE_APPROVAL';
    } else if (error.message && error.message.includes('email')) {
      message = 'An account with this email already exists.';
      code = 'EMAIL_IN_USE';
    } else {
      message = 'This record conflicts with an existing record.';
    }
  } else if (error instanceof multer.MulterError) {
    status = 400;
    code = 'UPLOAD_ERROR';
    if (error.code === 'LIMIT_FILE_SIZE') {
      message = `The file is too large. Maximum size is ${env.maxUploadMb} MB.`;
    } else if (error.code === 'LIMIT_FILE_COUNT') {
      message = 'Too many files in a single upload.';
    } else if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      message = 'Unexpected file field in the upload.';
    } else {
      message = `Upload failed: ${error.message}`;
    }
  } else if (error.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request payload is too large.';
  } else if (error.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body is not valid JSON.';
  }

  if (status >= 500) {
    logger.error('Unhandled request error', {
      path: req.originalUrl,
      method: req.method,
      error: error?.message,
      stack: env.isProduction ? undefined : error?.stack,
    });
    if (env.isProduction) message = 'An unexpected error occurred.';
  }

  return sendError(res, {
    status,
    message,
    code,
    details: details ? (Array.isArray(details) ? details : [details]) : undefined,
    stack: env.isProduction ? undefined : error?.stack,
  });
};
