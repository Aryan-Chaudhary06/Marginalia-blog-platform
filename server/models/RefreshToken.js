const mongoose = require('mongoose');

// Refresh tokens are persisted so we can invalidate them server-side on logout
// or rotation (a stateless JWT alone cannot be revoked before it expires).
const refreshTokenSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    // Store a hash, never the raw token, so a DB leak doesn't leak usable tokens.
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revoked: {
      type: Boolean,
      default: false,
    },
    // When a token is rotated, we link to its replacement for audit/debugging.
    replacedByTokenHash: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

// TTL index: MongoDB automatically purges expired refresh tokens from the collection.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('RefreshToken', refreshTokenSchema);
