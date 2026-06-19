const mongoose = require('mongoose');
const Post = require('../models/Post');
const Comment = require('../models/Comment');
const { isOwnerOrAdmin } = require('../middleware/rbac');

// GET /api/posts?cursor=<lastId>&limit=10
//
// Cursor-based pagination using _id as the cursor, NOT offset/skip().
//
// Why: offset pagination (`Post.find().skip(n).limit(10)`) requires MongoDB
// to walk and discard the first `n` documents on every single request, even
// though the client only wants documents n..n+10. As the collection grows,
// `skip(n)` does O(n) work to throw away n documents before it can return
// anything, so page 5000 costs proportionally more than page 1 — this
// degrades to O(n) per request and gets worse linearly as n grows.
//
// Cursor pagination instead asks "give me documents with _id less than the
// last one I saw" (`{ _id: { $lt: cursor } }`), which is answered directly
// by the existing index on _id (B-tree lookup) in O(log n) to find the
// starting point, then a bounded scan for `limit` documents — independent
// of how deep into the collection we are. That's the O(1)-per-page
// (relative to offset depth) property that matters at scale, and it's also
// stable under concurrent inserts: with skip/limit, a new post inserted
// while a user is paginating shifts every subsequent offset by one and can
// cause duplicate or skipped rows; a cursor on a monotonically
// ordered field doesn't have that problem.
//
// We sort _id descending (newest first) since ObjectIds are roughly
// time-ordered, so `$lt cursor` walks backward in time from the cursor.
const getPosts = async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 10, 50);
  const { cursor } = req.query;

  const query = {};
  if (cursor) {
    if (!mongoose.Types.ObjectId.isValid(cursor)) {
      return res.status(400).json({ message: 'Invalid cursor' });
    }
    query._id = { $lt: new mongoose.Types.ObjectId(cursor) };
  }

  const posts = await Post.find(query)
    .sort({ _id: -1 })
    .limit(limit)
    .populate('author', 'username')
    .lean();

  const nextCursor = posts.length === limit ? posts[posts.length - 1]._id : null;

  res.json({
    posts,
    nextCursor, // pass this back as ?cursor= to fetch the next page
    hasMore: Boolean(nextCursor),
  });
};

// GET /api/posts/:id
const getPostById = async (req, res) => {
  const post = await Post.findById(req.params.id).populate('author', 'username');
  if (!post) {
    return res.status(404).json({ message: 'Post not found' });
  }
  res.json({ post });
};

// POST /api/posts
const createPost = async (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) {
    return res.status(400).json({ message: 'title and content are required' });
  }

  const post = await Post.create({
    title,
    content,
    author: req.user._id,
  });

  res.status(201).json({ post });
};

// PUT /api/posts/:id
//
// Optimistic concurrency control — detects conflicting concurrent edits.
//
// The client must include the `version` it last read for this post. We
// perform a single atomic findOneAndUpdate filtered on BOTH _id AND
// version, and bump version by 1 in the same update. If another request
// edited the post in between (changing its version), this query matches
// zero documents — not because the post doesn't exist, but because the
// version we expected is stale — and we tell the client to reload and
// retry rather than silently overwriting the other edit (a "lost update").
const updatePost = async (req, res) => {
  const { id } = req.params;
  const { title, content, version } = req.body;

  if (version === undefined || version === null) {
    return res.status(400).json({ message: 'version is required for optimistic concurrency check' });
  }

  const existing = await Post.findById(id);
  if (!existing) {
    return res.status(404).json({ message: 'Post not found' });
  }

  if (!isOwnerOrAdmin(req, existing.author)) {
    return res.status(403).json({ message: 'Not authorized to edit this post' });
  }

  const update = {};
  if (title !== undefined) update.title = title;
  if (content !== undefined) update.content = content;

  const updatedPost = await Post.findOneAndUpdate(
    { _id: id, version: version }, // OCC check: only matches if version is still current
    { $set: update, $inc: { version: 1 } },
    { new: true }
  );

  if (!updatedPost) {
    // _id existed (we checked above) but version didn't match -> conflict.
    return res.status(409).json({
      message: 'Conflict: this post was modified by someone else since you loaded it. Please refresh and retry.',
    });
  }

  res.json({ post: updatedPost });
};

// DELETE /api/posts/:id  (owner or admin)
const deletePost = async (req, res) => {
  const post = await Post.findById(req.params.id);
  if (!post) {
    return res.status(404).json({ message: 'Post not found' });
  }

  if (!isOwnerOrAdmin(req, post.author)) {
    return res.status(403).json({ message: 'Not authorized to delete this post' });
  }

  await Post.deleteOne({ _id: post._id });
  await Comment.deleteMany({ post: post._id }); // cascade delete comments

  res.json({ message: 'Post deleted successfully' });
};

// POST /api/posts/:id/like
//
// Atomic operation — prevents race condition under concurrent writes.
//
// We deliberately do NOT do `const post = await Post.findById(id)` followed
// by `post.likeCount += 1; await post.save()`. That read-then-write pattern
// has a classic race condition: if two requests read likeCount=10
// concurrently, both compute 11, and both write 11 — one increment is lost,
// even though two users liked the post. Under load this silently
// undercounts likes.
//
// Instead we use a single findOneAndUpdate with the $inc operator, plus
// $addToSet to track which users have liked the post (so we can prevent
// double-likes and support unlike). MongoDB applies $inc as a single atomic
// document-level operation — there is no read-modify-write gap for another
// concurrent request to land in, so concurrent like requests can never lose
// an increment.
const likePost = async (req, res) => {
  const { id } = req.params;
  const userId = req.user._id;

  const alreadyLiked = await Post.exists({ _id: id, likes: userId });
  if (alreadyLiked) {
    return res.status(409).json({ message: 'Post already liked' });
  }

  const post = await Post.findOneAndUpdate(
    { _id: id, likes: { $ne: userId } }, // guard: only matches if not already liked
    {
      $addToSet: { likes: userId }, // idempotent add to the likers set
      $inc: { likeCount: 1 }, // atomic operation — prevents race condition under concurrent writes
    },
    { new: true }
  );

  if (!post) {
    return res.status(404).json({ message: 'Post not found or already liked' });
  }

  res.json({ likeCount: post.likeCount, liked: true });
};

// POST /api/posts/:id/unlike
const unlikePost = async (req, res) => {
  const { id } = req.params;
  const userId = req.user._id;

  const post = await Post.findOneAndUpdate(
    { _id: id, likes: userId }, // guard: only matches if currently liked
    {
      $pull: { likes: userId },
      $inc: { likeCount: -1 }, // atomic operation — prevents race condition under concurrent writes
    },
    { new: true }
  );

  if (!post) {
    return res.status(404).json({ message: 'Post not found or not liked yet' });
  }

  res.json({ likeCount: post.likeCount, liked: false });
};

module.exports = {
  getPosts,
  getPostById,
  createPost,
  updatePost,
  deletePost,
  likePost,
  unlikePost,
};
