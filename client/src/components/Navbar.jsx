import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <nav className="navbar">
      <Link to="/" className="navbar-brand">
        <span className="brand-mark">Marginalia</span>
        <span className="brand-tag">// notes on systems, written in the open</span>
      </Link>
      <div className="navbar-links">
        {user ? (
          <>
            <Link to="/new-post" className="btn-primary-link">
              Write a post
            </Link>
            <span className="navbar-user">
              {user.username}
              {user.role === 'admin' && <span className="badge">admin</span>}
            </span>
            <button onClick={handleLogout} className="btn-link">
              Log out
            </button>
          </>
        ) : (
          <>
            <Link to="/login">Log in</Link>
            <Link to="/register" className="btn-primary-link">
              Sign up
            </Link>
          </>
        )}
      </div>
    </nav>
  );
};

export default Navbar;
