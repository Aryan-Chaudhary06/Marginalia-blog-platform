import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPost } from '../api/posts';

const NewPost = () => {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { post } = await createPost({ title, content });
      navigate(`/posts/${post._id}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create post');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page">
      <p className="hero-eyebrow" style={{ marginTop: '2.5rem' }}>New draft</p>
      <h1 style={{ marginTop: '0.4rem' }}>Write something worth reading</h1>
      <p className="help-text" style={{ marginBottom: '1.5rem' }}>
        Published immediately and visible to everyone. You can edit or delete it later — only you
        (or an admin) will be able to.
      </p>
      <form onSubmit={handleSubmit} className="post-form">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={200}
          placeholder="Give it a title…"
        />
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          required
          rows={14}
          placeholder="Start writing…"
        />
        {error && <p className="error-banner">{error}</p>}
        <div className="btn-row">
          <button type="submit" disabled={submitting}>
            {submitting ? 'Publishing…' : 'Publish post'}
          </button>
          <button type="button" className="btn-secondary" onClick={() => navigate(-1)}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};

export default NewPost;
