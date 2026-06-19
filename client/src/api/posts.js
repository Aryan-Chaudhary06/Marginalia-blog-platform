import api from './axios';

// Cursor-based pagination: pass the last-seen post id as `cursor` to fetch
// the next page. Omit cursor for the first page.
export const fetchPosts = (cursor) =>
  api
    .get('/posts', { params: cursor ? { cursor, limit: 10 } : { limit: 10 } })
    .then((r) => r.data);

export const fetchPost = (id) => api.get(`/posts/${id}`).then((r) => r.data);

export const createPost = (payload) => api.post('/posts', payload).then((r) => r.data);

// Optimistic concurrency control: caller must pass the `version` they last
// read. If the server responds 409, the post was edited elsewhere in the
// meantime — the caller should refetch and let the user retry.
export const updatePost = (id, payload) => api.put(`/posts/${id}`, payload).then((r) => r.data);

export const deletePost = (id) => api.delete(`/posts/${id}`).then((r) => r.data);

export const likePost = (id) => api.post(`/posts/${id}/like`).then((r) => r.data);
export const unlikePost = (id) => api.post(`/posts/${id}/unlike`).then((r) => r.data);

export const fetchComments = (postId) => api.get(`/posts/${postId}/comments`).then((r) => r.data);
export const addComment = (postId, content) =>
  api.post(`/posts/${postId}/comments`, { content }).then((r) => r.data);
export const deleteComment = (commentId) =>
  api.delete(`/comments/${commentId}`).then((r) => r.data);
