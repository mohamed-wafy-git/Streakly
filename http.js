// Small helpers shared by every route.

// An error we expect and want to show to the user, with a status code.
export class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

// Wraps an async route so any error reaches the error handler (works in Express 4 and 5).
export const route = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
