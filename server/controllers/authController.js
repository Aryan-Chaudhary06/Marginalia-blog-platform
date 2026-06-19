const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const jwt = require('jsonwebtoken');
const {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  REFRESH_COOKIE_OPTIONS,
} = require('../utils/tokenUtils');

const REFRESH_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// Persist a freshly issued refresh token (hashed) so it can be looked up
// and invalidated later, and set it as an httpOnly cookie on the response.
const issueRefreshToken = async (res, user) => {
  const refreshToken = generateRefreshToken(user);
  await RefreshToken.create({
    user: user._id,
    tokenHash: hashToken(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_EXPIRY_MS),
  });
  res.cookie('refreshToken', refreshToken, REFRESH_COOKIE_OPTIONS);
};

// POST /api/auth/register
const register = async (req, res) => {
  const { username, email, password } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ message: 'username, email and password are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters' });
  }

  const existing = await User.findOne({ $or: [{ email }, { username }] });
  if (existing) {
    return res.status(409).json({ message: 'Username or email already in use' });
  }

  const user = await User.create({ username, email, password }); // role defaults to 'user'

  const accessToken = generateAccessToken(user);
  await issueRefreshToken(res, user);

  res.status(201).json({
    accessToken,
    user: { id: user._id, username: user.username, email: user.email, role: user.role },
  });
};

// POST /api/auth/login
const login = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'email and password are required' });
  }

  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }

  const accessToken = generateAccessToken(user);
  await issueRefreshToken(res, user);

  res.json({
    accessToken,
    user: { id: user._id, username: user.username, email: user.email, role: user.role },
  });
};

// POST /api/auth/refresh
// Refresh token rotation: every time a refresh token is used, it is revoked
// and a brand new one is issued and stored. This means a stolen refresh
// token can only be used once before the legitimate client's next refresh
// fails (because the token was already rotated/revoked), which is a strong
// signal of theft and limits the window an attacker can ride a stolen token.
const refresh = async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (!token) {
    return res.status(401).json({ message: 'No refresh token provided' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
  } catch (err) {
    res.clearCookie('refreshToken', { path: '/api/auth' });
    return res.status(401).json({ message: 'Invalid or expired refresh token' });
  }

  const tokenHash = hashToken(token);
  const storedToken = await RefreshToken.findOne({ tokenHash });

  if (!storedToken || storedToken.revoked || storedToken.expiresAt < new Date()) {
    // Reuse of a revoked/rotated token, or unknown token: treat as
    // compromised and clear the cookie. In a hardened version this could
    // also revoke ALL of the user's active refresh tokens.
    res.clearCookie('refreshToken', { path: '/api/auth' });
    return res.status(401).json({ message: 'Refresh token invalid or already used' });
  }

  const user = await User.findById(decoded.id);
  if (!user) {
    return res.status(401).json({ message: 'User no longer exists' });
  }

  // Rotate: revoke old token, issue + persist a new one.
  const newRefreshToken = generateRefreshToken(user);
  const newTokenHash = hashToken(newRefreshToken);

  storedToken.revoked = true;
  storedToken.replacedByTokenHash = newTokenHash;
  await storedToken.save();

  await RefreshToken.create({
    user: user._id,
    tokenHash: newTokenHash,
    expiresAt: new Date(Date.now() + REFRESH_EXPIRY_MS),
  });

  res.cookie('refreshToken', newRefreshToken, REFRESH_COOKIE_OPTIONS);

  const accessToken = generateAccessToken(user);
  res.json({ accessToken });
};

// POST /api/auth/logout
// Invalidates the refresh token server-side (not just clearing the cookie)
// so the token cannot be replayed even if it was copied before logout.
const logout = async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (token) {
    const tokenHash = hashToken(token);
    await RefreshToken.updateOne({ tokenHash }, { revoked: true });
  }
  res.clearCookie('refreshToken', { path: '/api/auth' });
  res.json({ message: 'Logged out successfully' });
};

// GET /api/auth/me
const getMe = async (req, res) => {
  res.json({
    user: {
      id: req.user._id,
      username: req.user.username,
      email: req.user.email,
      role: req.user.role,
    },
  });
};

module.exports = { register, login, refresh, logout, getMe };
