const jwt = require('jsonwebtoken');
const crypto = require('crypto');

// Short-lived access token. Sent in the response body, kept in memory on the
// client (NOT localStorage), attached as a Bearer header on API requests.
const generateAccessToken = (user) => {
  return jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRY || '15m' }
  );
};

// Long-lived refresh token. Returned to the caller ONLY so it can be set as
// an httpOnly cookie — it is never readable by client-side JS, which limits
// XSS-based theft. The raw token is also hashed before being persisted in
// the RefreshToken collection (see models/RefreshToken.js) so a database
// leak alone can't be replayed.
const generateRefreshToken = (user) => {
  return jwt.sign(
    { id: user._id },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRY || '7d' }
  );
};

const hashToken = (token) => {
  return crypto.createHash('sha256').update(token).digest('hex');
};

const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/api/auth', // only sent to auth endpoints (refresh/logout)
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days, matches JWT_REFRESH_EXPIRY default
};

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  REFRESH_COOKIE_OPTIONS,
};
