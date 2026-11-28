import { AppError } from '../utils/AppError.js';

/**
 * Zod validation middleware.
 * @param {import('zod').ZodTypeAny} schema
 * @param {'body'|'query'|'params'} source
 */
export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) return next(result.error);
  req[source] = result.data;
  return next();
};

export const parseObjectId = (value, label = 'identifier') => {
  if (!/^[a-fA-F0-9]{24}$/.test(String(value || ''))) {
    throw AppError.badRequest(`Invalid ${label}.`);
  }
  return value;
};
