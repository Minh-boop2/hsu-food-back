const jwt = require('jsonwebtoken');
const User = require('../models/User');

async function auth(req, res, next) {
  const match = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
  if (!match) return res.status(401).json({ message: 'Vui lòng đăng nhập.' });
  let payload;
  try { payload = jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ['HS256'] }); }
  catch { return res.status(401).json({ message: 'Phiên đăng nhập không hợp lệ.' }); }
  try {
    req.user = await User.findById(payload.sub);
    if (!req.user) return res.status(401).json({ message: 'Tài khoản không tồn tại.' });
    next();
  } catch (error) { next(error); }
}
function admin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Không có quyền quản trị.' });
  next();
}
module.exports = { auth, admin };
