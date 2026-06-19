const Comment = require('../models/Comment');
const Post = require('../models/Post');
const { isOwnerOrAdmin } = require('../middleware/rbac');

// GET /api/posts/:postId/comments
const getComments = async (req, res) => {
  const comments = await Comment.find({ post: req.params.postId })
    .populate('author', 'username')
    .sort({ createdAt: -1 });

  res.json({ comments });
};

// POST /api/posts/:postId/comments
const addComment = async (req, res) => {
  const { content } = req.body;
  const { postId } = req.params;

  if (!content || !content.trim()) {
    return res.status(400).json({ message: 'Comment content is required' });
  }

  const post = await Post.findById(postId);
  if (!post) {
    return res.status(404).json({ message: 'Post not found' });
  }

  const comment = await Comment.create({
    content,
    post: postId,
    author: req.user._id,
  });

  await comment.populate('author', 'username');

  res.status(201).json({ comment });
};

// DELETE /api/comments/:id  (owner or admin)
const deleteComment = async (req, res) => {
  const comment = await Comment.findById(req.params.id);
  if (!comment) {
    return res.status(404).json({ message: 'Comment not found' });
  }

  if (!isOwnerOrAdmin(req, comment.author)) {
    return res.status(403).json({ message: 'Not authorized to delete this comment' });
  }

  await Comment.deleteOne({ _id: comment._id });
  res.json({ message: 'Comment deleted successfully' });
};

module.exports = { getComments, addComment, deleteComment };
