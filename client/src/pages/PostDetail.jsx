import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { fetchPost, updatePost, deletePost } from '../api/posts';
import { fetchComments, addComment, deleteComment } from '../api/posts';
import { useAuth } from '../context/AuthContext';
import LikeButton from '../components/LikeButton';

const formatFull = (iso) =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

const PostDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [post, setPost] = useState(null);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [conflictError, setConflictError] = useState('');

  const [commentText, setCommentText] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [{ post }, { comments }] = await Promise.all([fetchPost(id), fetchComments(id)]);
      setPost(post);
      setComments(comments);
      setEditTitle(post.title);
      setEditContent(post.content);
    } catch (err) {
      setError('That post does not exist, or was removed.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const isOwner = (authorId) => user && user.id === authorId;
  const isOwnerOrAdmin = (authorId) => user && (user.role === 'admin' || user.id === authorId);
  const actingAsAdmin = (authorId) => user?.role === 'admin' && !isOwner(authorId);

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setConflictError('');
    try {
      // Send back the version we last read — server rejects with 409 if
      // someone else edited this post since we loaded it.
      const { post: updated } = await updatePost(id, {
        title: editTitle,
        content: editContent,
        version: post.version,
      });
      setPost(updated);
      setEditing(false);
    } catch (err) {
      if (err.response?.status === 409) {
        setConflictError(
          'Someone edited this post while you were working on it. Reload to see their version, then reapply your changes.'
        );
      } else {
        setConflictError(err.response?.data?.message || 'Failed to save changes.');
      }
    }
  };

  const handleDeletePost = async () => {
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    await deletePost(id);
    navigate('/');
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setCommentSubmitting(true);
    try {
      const { comment } = await addComment(id, commentText);
      setComments((prev) => [comment, ...prev]);
      setCommentText('');
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    await deleteComment(commentId);
    setComments((prev) => prev.filter((c) => c._id !== commentId));
  };

  if (loading) return <div className="centered">Loading post…</div>;
  if (error)
    return (
      <div className="page">
        <div className="empty-state">
          <div className="empty-icon">⌀</div>
          <h3>{error}</h3>
          <Link to="/"><button>Back to the feed</button></Link>
        </div>
      </div>
    );
  if (!post) return null;

  const liked = user ? post.likes?.includes(user.id) : false;
  const wasEdited = post.updatedAt !== post.createdAt;

  return (
    <div className="page">
      {editing ? (
        <>
          <p className="hero-eyebrow" style={{ marginTop: '2.5rem' }}>Editing draft</p>
          <div className="info-callout">
            <span className="info-icon">ⓘ</span>
            <span>
              This edit carries the version you loaded (<strong>v{post.version}</strong>). If
              someone else saves a change before you do, your save will be rejected with a
              conflict instead of silently overwriting theirs — that's optimistic concurrency
              control at work.
            </span>
          </div>
          <form onSubmit={handleSaveEdit} className="post-form">
            <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required />
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              rows={12}
              required
            />
            {conflictError && <p className="error-banner conflict-callout">{conflictError}</p>}
            <div className="btn-row">
              <button type="submit">Save changes</button>
              <button type="button" onClick={() => setEditing(false)} className="btn-secondary">
                Cancel
              </button>
              {conflictError && (
                <button type="button" onClick={load} className="btn-secondary">
                  Reload latest version
                </button>
              )}
            </div>
          </form>
        </>
      ) : (
        <>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2.3rem', marginTop: '2.5rem', lineHeight: 1.15 }}>
            {post.title}
          </h1>
          <p className="post-meta">
            {post.author?.username} · {formatFull(post.createdAt)}
            {wasEdited && ` · edited · v${post.version}`}
          </p>
          <p className="post-content">{post.content}</p>
          <div className="btn-row">
            <LikeButton postId={post._id} initialLikeCount={post.likeCount} initiallyLiked={liked} />
            {isOwnerOrAdmin(post.author?._id) && (
              <>
                <button onClick={() => setEditing(true)} className="btn-secondary">
                  Edit
                </button>
                <button onClick={handleDeletePost} className="btn-danger">
                  Delete
                </button>
              </>
            )}
          </div>
          {actingAsAdmin(post.author?._id) && (
            <p className="help-text">
              You're seeing edit/delete controls because of your <strong>admin</strong> role —
              you don't own this post.
            </p>
          )}
        </>
      )}

      <hr />

      <div className="section-label">
        <h2>Discussion</h2>
        <span className="count">{comments.length} comment{comments.length === 1 ? '' : 's'}</span>
      </div>

      {user ? (
        <form onSubmit={handleAddComment} className="comment-form">
          <textarea
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Add to the discussion…"
            rows={3}
          />
          <button type="submit" disabled={commentSubmitting || !commentText.trim()}>
            {commentSubmitting ? 'Posting…' : 'Post comment'}
          </button>
        </form>
      ) : (
        <p className="help-text" style={{ marginBottom: '1.25rem' }}>
          <Link to="/login" style={{ color: 'var(--accent-strong)', fontWeight: 600 }}>Log in</Link> to join the discussion.
        </p>
      )}

      {comments.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">💬</div>
          <h3>No comments yet</h3>
          <p>Be the first to respond.</p>
        </div>
      ) : (
        <ul className="comment-list">
          {comments.map((c) => (
            <li key={c._id} className="comment-item">
              <p className="comment-meta">
                <strong>{c.author?.username}</strong>
                <span>· {formatFull(c.createdAt)}</span>
              </p>
              <p>{c.content}</p>
              {isOwnerOrAdmin(c.author?._id) && (
                <button onClick={() => handleDeleteComment(c._id)} className="btn-link btn-danger">
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default PostDetail;
