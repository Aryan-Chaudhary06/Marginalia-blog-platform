// Run with: npm run seed
// Creates an admin user and a couple of sample posts for quick manual testing.
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Post = require('../models/Post');

const run = async () => {
  await connectDB();

  const existingAdmin = await User.findOne({ email: 'admin@example.com' });
  let admin = existingAdmin;
  if (!admin) {
    admin = await User.create({
      username: 'admin',
      email: 'admin@example.com',
      password: 'admin123',
      role: 'admin',
    });
    console.log('Created admin user: admin@example.com / admin123');
  } else {
    console.log('Admin user already exists, skipping.');
  }

  const postCount = await Post.countDocuments();
  if (postCount === 0) {
    await Post.create([
      { title: 'Welcome to the Blog Platform', content: 'This is the first seeded post.', author: admin._id },
      { title: 'Cursor Pagination Explained', content: 'Why O(1) beats O(n) at scale.', author: admin._id },
    ]);
    console.log('Created sample posts.');
  } else {
    console.log('Posts already exist, skipping.');
  }

  await mongoose.connection.close();
  process.exit(0);
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
