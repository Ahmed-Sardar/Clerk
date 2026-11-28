import { redactSensitiveText } from './redact.js';
export const sendSuccess = (res, { status = 200, data = null, message = 'OK', meta } = {}) =>
  res.status(status).json({
    success: true,
    message,
    data,
    ...(meta ? { meta } : {}),
  });

export const sendPaginated = (res, { items, page, limit, total, message = 'OK' }) => {
  const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;
  return res.status(200).json({
    success: true,
    message,
    data: items,
    meta: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  });
};

export const sendError = (
  res,
  { status = 500, message = 'Something went wrong.', code = 'ERROR', details }
) =>
  res.status(status).json({
    success: false,
    message: redactSensitiveText(message),
    error: { code, ...(details ? { details: JSON.parse(redactSensitiveText(JSON.stringify(details))) } : {}) },
  });
