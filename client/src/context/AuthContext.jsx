import { createContext, useContext, useEffect, useState } from 'react';
import { setAccessToken } from '../api/axios';
import { loginUser, registerUser, logoutUser, refreshSession, fetchMe } from '../api/auth';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // On first mount, try to silently refresh using the httpOnly cookie. This
  // is how the app "stays logged in" across a page reload even though the
  // access token itself is only ever kept in memory.
  useEffect(() => {
    (async () => {
      try {
        const { accessToken } = await refreshSession();
        setAccessToken(accessToken);
        const { user } = await fetchMe();
        setUser(user);
      } catch (err) {
        setAccessToken(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = async (email, password) => {
    const data = await loginUser({ email, password });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  };

  const register = async (username, email, password) => {
    const data = await registerUser({ username, email, password });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      await logoutUser();
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
