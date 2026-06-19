import { Link } from 'react-router-dom';
import LikeButton from './LikeButton';
import { useAuth } from '../context/AuthContext';

const formatDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

const PostCard = ({ post }) => {
  const { user } = useAuth();
  const liked = user ? post.likes?.includes(user.id) : false;

  return (
    <article className="post-card">
      <h2>
        <Link to={`/posts/${post._id}`}>{post.title}</Link>
      </h2>
      <p className="post-meta">
        {post.author?.username || 'unknown'} · {formatDate(post.createdAt)}
        {post.version > 0 && ` · revised ${post.version}×`}
      </p>
      <p className="post-excerpt">
        {post.content.slice(0, 180)}
        {post.content.length > 180 ? '…' : ''}
      </p>
      <div className="btn-row" style={{ margin: '0' }}>
        <LikeButton postId={post._id} initialLikeCount={post.likeCount} initiallyLiked={liked} />
        <Link to={`/posts/${post._id}`} className="btn-link">
          Read &amp; discuss →
        </Link>
      </div>
    </article>
  );
};

export default PostCard;
