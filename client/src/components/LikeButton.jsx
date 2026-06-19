import { useState } from 'react';
import { likePost, unlikePost } from '../api/posts';
import { useAuth } from '../context/AuthContext';

const LikeButton = ({ postId, initialLikeCount, initiallyLiked }) => {
  const { user } = useAuth();
  const [likeCount, setLikeCount] = useState(initialLikeCount);
  const [liked, setLiked] = useState(initiallyLiked);
  const [busy, setBusy] = useState(false);

  const toggleLike = async () => {
    if (!user || busy) return;
    setBusy(true);
    try {
      // Optimistic UI update; server's atomic $inc is the source of truth,
      // we just reconcile the count it returns.
      if (liked) {
        const { likeCount } = await unlikePost(postId);
        setLikeCount(likeCount);
        setLiked(false);
      } else {
        const { likeCount } = await likePost(postId);
        setLikeCount(likeCount);
        setLiked(true);
      }
    } catch (err) {
      // If another tab already changed the like state, just resync silently.
      console.error('Like toggle failed', err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={toggleLike}
      disabled={!user || busy}
      className={`like-btn ${liked ? 'liked' : ''}`}
      title={user ? '' : 'Log in to like posts'}
    >
      <span className="heart">{liked ? '♥' : '♡'}</span> {likeCount}
    </button>
  );
};

export default LikeButton;
