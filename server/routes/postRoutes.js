const express = require('express');
const router = express.Router();
const asyncHandler = require('../utils/asyncHandler');
const { protect, optionalAuth } = require('../middleware/auth');
const postController = require('../controllers/postController');
const commentController = require('../controllers/commentController');

// Public reads (optionalAuth so we *could* annotate "liked by me" later without
// requiring auth just to browse).
router.get('/', optionalAuth, asyncHandler(postController.getPosts));
router.get('/:id', optionalAuth, asyncHandler(postController.getPostById));

// Writes require auth.
router.post('/', protect, asyncHandler(postController.createPost));
router.put('/:id', protect, asyncHandler(postController.updatePost));
router.delete('/:id', protect, asyncHandler(postController.deletePost));

router.post('/:id/like', protect, asyncHandler(postController.likePost));
router.post('/:id/unlike', protect, asyncHandler(postController.unlikePost));

// Comments nested under a post.
router.get('/:postId/comments', asyncHandler(commentController.getComments));
router.post('/:postId/comments', protect, asyncHandler(commentController.addComment));

module.exports = router;
