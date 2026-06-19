const mongoose = require('mongoose');

const postSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    content: {
      type: String,
      required: true,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    // Likes are stored as a set of user ids so unlike is a simple $pull
    // and "did current user like this" is an O(1) membership check on the client.
    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    likeCount: {
      type: Number,
      default: 0,
    },
    // Optimistic Concurrency Control (OCC) version counter.
    // Incremented on every successful edit. The client must send back the
    // version it last read; if it no longer matches, someone else edited
    // the post in between and we reject with 409 Conflict instead of
    // silently overwriting their change. See controllers/postController.js.
    version: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

// Supports cursor-based pagination ordered by _id (see postController.getPosts).
postSchema.index({ _id: -1 });

module.exports = mongoose.model('Post', postSchema);
