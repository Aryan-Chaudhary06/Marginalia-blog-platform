// Async middleware pipeline.
//
// Wraps an async Express route handler so that any rejected promise (i.e. any
// thrown error inside an `await`) is automatically forwarded to `next(err)`
// instead of crashing the process or requiring a try/catch block in every
// single controller function. Express's default error handling does not
// understand promises, so without this, an unhandled rejection in an async
// route handler would either hang the request or crash the server.
//
// Usage:
//   router.get('/posts', asyncHandler(postController.getPosts));
//
// This is the ONE place error-forwarding logic lives; every route in
// routes/ uses this wrapper, so controllers stay free of repetitive
// try/catch boilerplate and all errors flow into the centralized error
// handler in middleware/errorHandler.js.
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = asyncHandler;
