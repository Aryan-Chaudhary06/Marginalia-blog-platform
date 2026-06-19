const express = require('express');
const router = express.Router();
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');
const commentController = require('../controllers/commentController');

router.delete('/:id', protect, asyncHandler(commentController.deleteComment));

module.exports = router;
