require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
async function main() {
  const email = process.argv[2];
  if (!email || !process.env.MONGODB_URI) { console.error('Cần MONGODB_URI và email tài khoản đã đăng ký.'); process.exitCode = 1; return; }
  await mongoose.connect(process.env.MONGODB_URI);
  const user = await User.findOneAndUpdate({ email: email.trim().toLowerCase() }, { role: 'admin' });
  if (!user) { console.error('Không tìm thấy tài khoản.'); process.exitCode = 1; return; }
  console.log('Đã cấp quyền admin cho tài khoản.');
}
main().catch(error => { console.error('Không thể cấp quyền:', error.name); process.exitCode = 1; }).finally(() => mongoose.disconnect());
