# Marginalia — a MERN Blog Platform

A full-stack blog platform built with MongoDB, Express, React, and Node.js.
Supports user authentication (JWT access tokens + rotating refresh tokens),
CRUD blog posts, comments, likes, and role-based access control — wrapped
in an editorial "engineering notebook" UI: warm paper background, serif
headlines, monospace metadata, one amber accent. Not another generic
admin-panel-blue dashboard.

This README covers what the app looks and feels like, local setup, the
engineering decisions behind the backend's most interview-relevant
features, and a full step-by-step guide to pushing this project to GitHub.

---

## Tech stack

**Backend:** MongoDB, Mongoose, Express.js, Node.js, JWT (`jsonwebtoken`), bcryptjs
**Frontend:** React 18 (Vite), React Router, Axios

No external rate-limiting, pagination, or caching libraries are used on the
backend — those pieces are implemented from scratch (see
**Concurrency & Performance Design Decisions** below) specifically to
demonstrate the underlying mechanics rather than hide them behind a package.

---

## Project structure

```
blog-platform/
├── server/                       # Express API
│   ├── config/
│   │   └── db.js                  # Mongoose connection
│   ├── models/
│   │   ├── User.js                # role: 'user' | 'admin'
│   │   ├── Post.js                # likes[], likeCount, version (OCC)
│   │   ├── Comment.js
│   │   └── RefreshToken.js        # hashed, revocable, TTL-indexed
│   ├── middleware/
│   │   ├── auth.js                # protect / optionalAuth (JWT verify)
│   │   ├── rbac.js                # requireRole, isOwnerOrAdmin
│   │   ├── rateLimiter.js         # token bucket, from scratch
│   │   └── errorHandler.js        # centralized error formatting
│   ├── controllers/
│   │   ├── authController.js      # register/login/refresh/logout
│   │   ├── postController.js      # atomic likes, cursor pagination, OCC edits
│   │   └── commentController.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── postRoutes.js
│   │   └── commentRoutes.js
│   ├── utils/
│   │   ├── asyncHandler.js        # wraps every async route handler
│   │   ├── tokenUtils.js          # JWT signing, cookie options, hashing
│   │   └── seed.js                # creates an admin user + sample posts
│   ├── server.js
│   ├── package.json
│   └── .env.example
└── client/                       # React (Vite) frontend
    ├── index.html                 # Google Fonts + page title
    └── src/
        ├── api/                    axios.js, auth.js, posts.js
        ├── components/             Navbar, Footer, PostCard, LikeButton, ProtectedRoute
        ├── context/                AuthContext.jsx
        ├── pages/                  Home, Login, Register, PostDetail, NewPost
        ├── App.jsx, main.jsx, index.css
        ├── package.json
        └── .env.example
```

---

## Local setup

### Prerequisites

- Node.js 18+
- A running MongoDB instance (local `mongod`, or a free [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) cluster)
- A GitHub account, if you're pushing this up (see the guide below)

### 1. Install dependencies

```bash
cd server && npm install
cd ../client && npm install
```

### 2. Configure environment variables

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Edit `server/.env` and set real values — especially the JWT secrets.
Generate two different random strings:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Run that twice; paste one output into `JWT_ACCESS_SECRET` and the other
into `JWT_REFRESH_SECRET`. Set `MONGO_URI` to your local or Atlas
connection string.

### 3. (Optional) Seed sample data

```bash
cd server
npm run seed
```

Creates an admin user (`admin@example.com` / `admin123`) and two sample
posts so the feed isn't empty on first run.

### 4. Run both servers

```bash
# Terminal 1
cd server
npm run dev      # http://localhost:5000

# Terminal 2
cd client
npm run dev      # http://localhost:5173
```

Visit `http://localhost:5173`.

---

## Concurrency & Performance Design Decisions

The four pieces of this project specifically built to demonstrate backend
engineering judgment under concurrent load, rather than just "make the
feature work."

### 1. Atomic like counter (no read-then-write)

**File:** `server/controllers/postController.js` → `likePost` / `unlikePost`

The naive way to implement a like counter is:

```js
const post = await Post.findById(id);
post.likeCount += 1;
await post.save();
```

This has a race condition: if two requests both read `likeCount = 10`
before either writes back, both compute `11`, and the second write
clobbers the first — one like is silently lost. Under concurrent traffic
this undercounts in a way that's hard to notice in a quick manual test,
which is exactly why it's a common production bug.

The fix is to never read the value into application memory before
mutating it. A single `findOneAndUpdate` with the `$inc` operator tells
MongoDB to perform the increment atomically, as one indivisible
document-level operation:

```js
await Post.findOneAndUpdate(
  { _id: id, likes: { $ne: userId } },
  { $addToSet: { likes: userId }, $inc: { likeCount: 1 } }, // atomic operation — prevents race condition under concurrent writes
  { new: true }
);
```

There is no gap between "read" and "write" for a second concurrent request
to land in, so N concurrent like requests always produce exactly N
increments.

### 2. Token bucket rate limiter (built from scratch)

**File:** `server/middleware/rateLimiter.js`

No `express-rate-limit` — this is a manual token bucket implementation,
demonstrating concurrent request handling with shared mutable state. Each
client IP gets a bucket `{ tokens, lastRefill }`, stored in a plain JS
object living in process memory.

**Why token bucket over a fixed window counter:** a fixed window allows a
2x burst at the window boundary. A token bucket refills continuously, so
bursts are naturally smoothed and bounded by the bucket's capacity.

**Why this is safe without a mutex:** Node.js runs JS on a single thread,
so the body of `consumeToken()` always runs to completion before the event
loop can interleave another request's read/modify of the same bucket —
safe by virtue of the language's execution model, not because of explicit
locking.

Applied to `/api/auth/login` and `/api/auth/register` to blunt brute-force
credential attacks.

**Caveat:** this in-memory store is per-process. In a horizontally scaled
deployment with multiple Node instances, each would keep its own bucket,
effectively multiplying the real limit by the instance count. A production
version would back this with a shared store (Redis) using the same
algorithm.

### 3. Cursor-based pagination (not `skip()`)

**File:** `server/controllers/postController.js` → `getPosts`

`GET /api/posts?cursor=<lastId>&limit=10` uses `_id` as the pagination
cursor:

```js
const query = cursor ? { _id: { $lt: new ObjectId(cursor) } } : {};
const posts = await Post.find(query).sort({ _id: -1 }).limit(limit);
```

**Why not offset pagination (`skip(n).limit(10)`):** to return page 500,
`skip(5000)` makes MongoDB walk and discard the first 5000 matching
documents before returning anything — `O(n)` work per request, getting
linearly worse the deeper a client paginates.

Cursor pagination instead seeks directly to the cursor position via the
existing `_id` index (B-tree, `O(log n)`) and scans forward only `limit`
documents — independent of how deep into the collection the cursor is.
**Cost per page is flat, not proportional to how many pages came before
it.** It's also stable under concurrent inserts, unlike `skip()`, which
can skip or duplicate rows if the collection changes mid-pagination.

### 4. Optimistic concurrency control on post edits

**File:** `server/controllers/postController.js` → `updatePost`, `server/models/Post.js`

Every post has a `version` integer, incremented on every successful edit.
The client sends back the `version` it last read; the update query filters
on **both** `_id` and `version`, bumping version in the same atomic
operation:

```js
const updatedPost = await Post.findOneAndUpdate(
  { _id: id, version: version }, // optimistic concurrency control — detects conflicting concurrent edits
  { $set: update, $inc: { version: 1 } },
  { new: true }
);
if (!updatedPost) {
  return res.status(409).json({ message: 'Conflict...' });
}
```

If the post still exists but the query comes back empty, the `_id`
matched but `version` didn't — someone else's edit landed in between.
Rather than silently overwriting their change (a "lost update"), the API
returns `409 Conflict` and the client (in `PostDetail.jsx`) prompts the
user to reload and retry.

Chosen over pessimistic locking because for a low-contention resource like
a blog post, paying a locking cost on every edit isn't worth it when real
conflicts are rare — optimistic concurrency only pays a cost on the rare
path where a conflict actually happens.

---

## Other implementation notes

- **Refresh token rotation:** every `/api/auth/refresh` call revokes the
  refresh token just used and issues a new one, both stored hashed in
  MongoDB (`models/RefreshToken.js`). Reuse of an already-rotated token is
  rejected — a strong signal of theft. Refresh tokens live only in an
  `httpOnly`, `sameSite=strict` cookie scoped to `/api/auth`; access
  tokens live in memory on the client only (`client/src/api/axios.js`).
- **`asyncHandler` (`server/utils/asyncHandler.js`):** every async
  controller is wrapped so a rejected promise is forwarded to Express's
  error-handling middleware instead of needing `try/catch` in every route.
- **RBAC (`server/middleware/rbac.js`):** `User.role` is `'user'` or
  `'admin'`. Delete operations check `isOwnerOrAdmin(req, resourceOwnerId)`
  — the resource owner or any admin can delete; everyone else gets `403`.
  The frontend (`PostDetail.jsx`) also surfaces a short note when an admin
  is acting on content they don't own, so the UI doesn't look buggy or
  arbitrary.

---

## API reference (quick summary)

| Method | Endpoint | Auth | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | rate-limited | |
| POST | `/api/auth/login` | rate-limited | |
| POST | `/api/auth/refresh` | cookie | rotates refresh token |
| POST | `/api/auth/logout` | cookie | revokes refresh token |
| GET | `/api/auth/me` | required | |
| GET | `/api/posts?cursor=&limit=` | public | cursor pagination |
| GET | `/api/posts/:id` | public | |
| POST | `/api/posts` | required | |
| PUT | `/api/posts/:id` | owner/admin | requires `version`, may 409 |
| DELETE | `/api/posts/:id` | owner/admin | |
| POST | `/api/posts/:id/like` | required | atomic `$inc` |
| POST | `/api/posts/:id/unlike` | required | atomic `$inc` |
| GET | `/api/posts/:postId/comments` | public | |
| POST | `/api/posts/:postId/comments` | required | |
| DELETE | `/api/comments/:id` | owner/admin | |

---
