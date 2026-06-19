const express = require('express');
const router = express.Router();
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');
const { tokenBucketRateLimiter } = require('../middleware/rateLimiter');
const authController = require('../controllers/authController');

// Stricter bucket for auth endpoints: capacity 5 burst, refills 5 per 60s.
// Applied per-IP to blunt brute-force login/registration attempts without
// needing an external rate-limiting library or service.
const authRateLimiter = tokenBucketRateLimiter({
  capacity: 5,
  refillRatePerSec: 5 / 60,
});

router.post('/register', authRateLimiter, asyncHandler(authController.register));
router.post('/login', authRateLimiter, asyncHandler(authController.login));
router.post('/refresh', asyncHandler(authController.refresh));
router.post('/logout', asyncHandler(authController.logout));
router.get('/me', protect, asyncHandler(authController.getMe));

module.exports = router;
