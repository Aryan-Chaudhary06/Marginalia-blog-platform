import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { fetchPosts } from '../api/posts';
import PostCard from '../components/PostCard';
import { useAuth } from '../context/AuthContext';

const SkeletonFeed = () => (
  <>
    <div className="skeleton skeleton-card" />
    <div className="skeleton skeleton-card" />
    <div className="skeleton skeleton-card" />
  </>
);

const Home = () => {
  const { user } = useAuth();
  const [posts, setPosts] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [initialLoad, setInitialLoad] = useState(true);
  const [error, setError] = useState('');

  const loadFirstPage = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchPosts(); // no cursor = first page
      setPosts(data.posts);
      setCursor(data.nextCursor);
      setHasMore(data.hasMore);
    } catch (err) {
      setError('Failed to load posts. Is the API server running?');
    } finally {
      setLoading(false);
      setInitialLoad(false);
    }
  }, []);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage]);

  const loadMore = async () => {
    if (!cursor || loading) return;
    setLoading(true);
    try {
      // Pass the last post's _id as the cursor — see server-side
      // controllers/postController.getPosts for why this beats skip().
      const data = await fetchPosts(cursor);
      setPosts((prev) => [...prev, ...data.posts]);
      setCursor(data.nextCursor);
      setHasMore(data.hasMore);
    } catch (err) {
      setError('Failed to load more posts.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page">
      <section className="hero">
        <p className="hero-eyebrow">A blog platform, built in the open</p>
        <h1>Posts worth a second read.</h1>
        <p>
          Marginalia is a small publishing space for writeups, postmortems, and notes-to-self.
          Anyone can read. Sign up to write, comment, and like what resonates.
        </p>
        <div className="hero-stats">
          <span><strong>{posts.length}+</strong> posts loaded</span>
          <span>Sorted by <strong>newest first</strong></span>
          {!user && <span>→ <Link to="/register" style={{ color: 'var(--accent-strong)', fontWeight: 600, textDecoration: 'none' }}>Join free</Link></span>}
        </div>
      </section>

      <div className="section-label">
        <h2>Latest posts</h2>
        {!initialLoad && <span className="count">{posts.length} loaded</span>}
      </div>

      {error && <p className="error-banner">{error}</p>}

      {initialLoad ? (
        <SkeletonFeed />
      ) : posts.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">✎</div>
          <h3>Nothing here yet</h3>
          <p>This feed is empty — be the first to publish something worth reading.</p>
          {user ? (
            <Link to="/new-post"><button>Write the first post</button></Link>
          ) : (
            <Link to="/register"><button>Create an account to write</button></Link>
          )}
        </div>
      ) : (
        <>
          {posts.map((post) => (
            <PostCard key={post._id} post={post} />
          ))}
          {hasMore && (
            <button onClick={loadMore} disabled={loading} className="load-more-btn">
              {loading ? 'Loading…' : 'Load more posts'}
            </button>
          )}
          {!hasMore && posts.length > 0 && (
            <p className="centered">— end of feed —</p>
          )}
        </>
      )}
    </div>
  );
};

export default Home;
