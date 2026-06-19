// Role-based access control.
//
// Usage: router.delete('/posts/:id', protect, requireRole('admin'), ...)
// or, more commonly here, used inside controllers as a check against
// req.user.role combined with resource ownership (see postController /
// commentController: "is owner OR is admin").
//
// Exposed as a middleware factory for routes that should be admin-only
// regardless of ownership (e.g. a future /api/admin/users endpoint).
const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Not authorized' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Forbidden: requires role [${allowedRoles.join(', ')}]`,
      });
    }
    next();
  };
};

// Helper used inline in controllers to express "owner OR admin" checks
// without duplicating the role-comparison logic everywhere.
const isOwnerOrAdmin = (req, resourceOwnerId) => {
  if (req.user.role === 'admin') return true;
  return req.user._id.toString() === resourceOwnerId.toString();
};

module.exports = { requireRole, isOwnerOrAdmin };
