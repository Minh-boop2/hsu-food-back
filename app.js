const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("./models/User");
const Category = require("./models/Category");
const Product = require("./models/Product");
const Order = require("./models/Order");
const { auth, admin } = require("./middleware/auth");
const multer = require("multer");
const Image = require("./models/Image");
const Reservation = require("./models/Reservation");
const app = express();
app.disable("x-powered-by");
app.use(cors());
app.use(express.json({ limit: "32kb" }));
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
const bad = (res, message) => res.status(400).json({ message });
const text = (value, max) =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.trim().length <= max;
const id = (value) =>
  typeof value === "string" && mongoose.isValidObjectId(value);
app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.get("/api/favorites", auth, wrap(async (req, res) => {
  const user = await User.findById(req.user._id).populate({ path: "favorites", populate: { path: "category", select: "name" } });
  res.json(user.favorites);
}));
app.put("/api/favorites/:id", auth, wrap(async (req, res) => {
  if (!id(req.params.id)) return bad(res, "Mã món không hợp lệ.");
  if (!(await Product.exists({ _id: req.params.id }))) return res.status(404).json({ message: "Không tìm thấy món." });
  await User.updateOne({ _id: req.user._id }, { $addToSet: { favorites: req.params.id } });
  res.json({ message: "Đã thêm món yêu thích." });
}));
app.delete("/api/favorites/:id", auth, wrap(async (req, res) => {
  if (!id(req.params.id)) return bad(res, "Mã món không hợp lệ.");
  await User.updateOne({ _id: req.user._id }, { $pull: { favorites: req.params.id } });
  res.json({ message: "Đã bỏ món yêu thích." });
}));
app.get("/api/reservations", auth, wrap(async (req, res) => {
  const filter = req.user.role === "admin" && req.query.all === "true" ? {} : { user: req.user._id };
  const phone = req.query.phone;
  if (phone !== undefined && phone !== "") {
    // So khớp theo các chữ số, bỏ qua dấu cách/gạch/ngoặc trong số đã lưu.
    const digits = typeof phone === "string" ? phone.replace(/\D/g, "") : "";
    if (!digits || digits.length > 20) return bad(res, "Số điện thoại tìm kiếm không hợp lệ.");
    filter.phone = { $regex: digits.split("").join("\\D*") };
  }
  res.json(await Reservation.find(filter).sort({ time: -1 }));
}));
app.post("/api/reservations", auth, wrap(async (req, res) => {
  const { name, phone, guests, time } = req.body || {};
  const date = typeof time === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(time) ? new Date(time) : new Date(NaN);
  if (!text(name, 100) || !text(phone, 20) || !/^[+\d\s().-]{8,20}$/.test(phone) || !Number.isInteger(guests) || guests < 1 || guests > 100 || !Number.isFinite(date.getTime()) || date.getTime() <= Date.now() || date.getUTCSeconds() !== 0 || date.getUTCMilliseconds() !== 0)
    return bad(res, "Thông tin đặt bàn không hợp lệ. Vui lòng chọn giờ trong tương lai.");
  try {
    res.status(201).json(await Reservation.create({ user: req.user._id, name, phone, guests, time: date }));
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "Khung giờ này đã có khách đặt. Vui lòng chọn giờ khác." });
    throw error;
  }
}));
app.patch("/api/reservations/:id/status", auth, admin, wrap(async (req, res) => {
  if (!id(req.params.id) || !["arrived", "completed", "cancelled"].includes(req.body?.status)) return bad(res, "Trạng thái hoặc mã đặt bàn không hợp lệ.");
  const previous = req.body.status === "completed" ? "arrived" : "booked";
  const reservation = await Reservation.findOneAndUpdate({ _id: req.params.id, status: previous }, { status: req.body.status }, { new: true, runValidators: true });
  if (!reservation) return res.status(409).json({ message: "Không tìm thấy lượt đặt hoặc trạng thái đã thay đổi." });
  res.json(reservation);
}));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
app.post("/api/uploads", auth, admin, upload.single("image"), wrap(async (req, res) => {
  const data = req.file?.buffer;
  const jpeg = data && data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  const png = data && data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = data && data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
  if (!jpeg && !png && !webp) return bad(res, "Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.");
  const image = await Image.create({ data, contentType: jpeg ? "image/jpeg" : png ? "image/png" : "image/webp" });
  res.status(201).json({ url: `/api/images/${image.id}` });
}));
app.get("/api/images/:id", wrap(async (req, res) => {
  if (!id(req.params.id)) return bad(res, "Mã ảnh không hợp lệ.");
  const image = await Image.findById(req.params.id);
  if (!image) return res.status(404).json({ message: "Không tìm thấy ảnh." });
  res.set("Cache-Control", "public, max-age=86400");
  res.type(image.contentType).send(image.data);
}));
app.post(
  "/api/auth/register",
  wrap(async (req, res) => {
    const { name, email, password } = req.body || {};
    if (
      !text(name, 100) ||
      !text(email, 254) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof password !== "string" ||
      password.length < 8 ||
      Buffer.byteLength(password) > 72
    )
      return bad(
        res,
        "Tên, email hoặc mật khẩu không hợp lệ (mật khẩu từ 8 ký tự, tối đa 72 byte).",
      );
    await User.create({
      name,
      email,
      password: await bcrypt.hash(password, 12),
    });
    res.status(201).json({ message: "Đăng ký thành công." });
  }),
);
app.post(
  "/api/auth/login",
  wrap(async (req, res) => {
    const { email, password } = req.body || {};
    if (
      !text(email, 254) ||
      typeof password !== "string" ||
      Buffer.byteLength(password) > 72
    )
      return bad(res, "Thông tin đăng nhập không hợp lệ.");
    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    }).select("+password");
    if (!user || !(await bcrypt.compare(password, user.password)))
      return res
        .status(401)
        .json({ message: "Email hoặc mật khẩu không đúng." });
    const token = jwt.sign({}, process.env.JWT_SECRET, {
      subject: String(user._id),
      expiresIn: "7d",
      algorithm: "HS256",
    });
    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  }),
);
app.get("/api/auth/me", auth, (req, res) =>
  res.json({
    id: req.user.id,
    name: req.user.name,
    email: req.user.email,
    role: req.user.role,
  }),
);
app.get(
  "/api/categories",
  wrap(async (req, res) => res.json(await Category.find().sort("name"))),
);
app.post(
  "/api/categories",
  auth,
  admin,
  wrap(async (req, res) => {
    if (!text(req.body?.name, 100))
      return bad(res, "Tên danh mục không hợp lệ.");
    res.status(201).json(await Category.create({ name: req.body.name }));
  }),
);
app.patch(
  "/api/categories/:id",
  auth,
  admin,
  wrap(async (req, res) => {
    if (!id(req.params.id)) return bad(res, "Mã danh mục không hợp lệ.");
    if (!text(req.body?.name, 100)) return bad(res, "Tên danh mục không hợp lệ.");
    const category = await Category.findByIdAndUpdate(
      req.params.id,
      { name: req.body.name.trim() },
      { new: true, runValidators: true },
    );
    if (!category) return res.status(404).json({ message: "Không tìm thấy danh mục." });
    res.json(category);
  }),
);
app.get(
  "/api/products",
  wrap(async (req, res) => {
    const filter = {};
    if (req.query.search) {
      if (!text(req.query.search, 100))
        return bad(res, "Từ khóa không hợp lệ.");
      filter.name = {
        $regex: req.query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };
    }
    if (req.query.category) {
      if (!id(req.query.category)) return bad(res, "Danh mục không hợp lệ.");
      filter.category = req.query.category;
    }
    res.json(
      await Product.find(filter).populate("category", "name").sort("name"),
    );
  }),
);
app.get(
  "/api/products/:id",
  wrap(async (req, res) => {
    if (!id(req.params.id)) return bad(res, "Mã món không hợp lệ.");
    const product = await Product.findById(req.params.id).populate(
      "category",
      "name",
    );
    if (!product)
      return res.status(404).json({ message: "Không tìm thấy món." });
    res.json(product);
  }),
);
async function saveProduct(req, res, editing) {
  const {
    name,
    description = "",
    price,
    image = "",
    category,
    available = true,
  } = req.body || {};
  if (
    !text(name, 100) ||
    typeof description !== "string" ||
    description.length > 2000 ||
    !Number.isSafeInteger(price) ||
    price < 0 ||
    typeof image !== "string" ||
    image.length > 2048 ||
    (image && !/^https?:\/\//i.test(image) && !/^\/api\/images\/[a-f\d]{24}$/i.test(image)) ||
    !id(category) ||
    typeof available !== "boolean"
  )
    return bad(res, "Thông tin món không hợp lệ.");
  if (!(await Category.exists({ _id: category })))
    return bad(res, "Danh mục không tồn tại.");
  if (editing && !id(req.params.id)) return bad(res, "Mã món không hợp lệ.");
  const values = { name, description, price, image, category, available };
  const product = editing
    ? await Product.findByIdAndUpdate(req.params.id, values, {
        new: true,
        runValidators: true,
      })
    : await Product.create(values);
  if (!product) return res.status(404).json({ message: "Không tìm thấy món." });
  res.status(editing ? 200 : 201).json(product);
}
app.post(
  "/api/products",
  auth,
  admin,
  wrap((req, res) => saveProduct(req, res, false)),
);
app.put(
  "/api/products/:id",
  auth,
  admin,
  wrap((req, res) => saveProduct(req, res, true)),
);
app.post(
  "/api/orders",
  auth,
  wrap(async (req, res) => {
    const { recipient, phone, address, note = "", items } = req.body || {};
    if (!text(recipient, 100)) return bad(res, "Vui lòng nhập tên người nhận (tối đa 100 ký tự).");
    if (!text(phone, 20) || !/^[+\d\s().-]{8,20}$/.test(phone)) return bad(res, "Số điện thoại không hợp lệ (8–20 ký tự).");
    if (!text(address, 300)) return bad(res, "Vui lòng nhập địa chỉ giao hàng (tối đa 300 ký tự).");
    if (typeof note !== "string" || note.length > 500) return bad(res, "Ghi chú không được vượt quá 500 ký tự.");
    if (!Array.isArray(items) || !items.length) return bad(res, "Giỏ hàng đang trống.");
    if (items.length > 50) return bad(res, "Đơn hàng có tối đa 50 món khác nhau.");
    if (items.some(
        (i) =>
          !i ||
          !id(i.product) ||
          !Number.isInteger(i.quantity) ||
          i.quantity < 1 ||
          i.quantity > 100,
      )) return bad(res, "Món hoặc số lượng không hợp lệ (mỗi món từ 1 đến 100).");
    if (new Set(items.map((i) => i.product.toLowerCase())).size !== items.length)
      return bad(res, "Giỏ hàng có món bị trùng.");
    const products = await Product.find({
      _id: { $in: items.map((i) => i.product) },
      available: true,
    });
    if (products.length !== items.length)
      return bad(res, "Một số món không tồn tại hoặc đã ngừng bán.");
    const snapshots = items.map((i) => {
      const p = products.find((p) => p.id === i.product.toLowerCase());
      return {
        product: p._id,
        name: p.name,
        price: p.price,
        quantity: i.quantity,
      };
    });
    const total = snapshots.reduce((sum, i) => sum + i.price * i.quantity, 0);
    if (!Number.isSafeInteger(total))
      return bad(res, "Tổng tiền không hợp lệ.");
    res
      .status(201)
      .json(
        await Order.create({
          user: req.user._id,
          recipient,
          phone,
          address,
          fulfillment: "delivery",
          payment: "cash_on_delivery",
          note,
          items: snapshots,
          total,
        }),
      );
  }),
);
app.get(
  "/api/orders",
  auth,
  wrap(async (req, res) =>
    res.json(
      await Order.find(
        req.user.role === "admin" && req.query.all === "true"
          ? {}
          : { user: req.user._id },
      ).sort({ createdAt: -1 }),
    ),
  ),
);
app.get(
  "/api/admin/revenue",
  auth,
  admin,
  wrap(async (req, res) => {
    const date = req.query.date;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad(res, "Vui lòng chọn ngày hợp lệ (YYYY-MM-DD).");
    const selected = new Date(`${date}T00:00:00.000Z`);
    if (!Number.isFinite(selected.getTime()) || selected.toISOString().slice(0, 10) !== date || selected.getUTCFullYear() < 2000 || selected.getUTCFullYear() > 9998)
      return bad(res, "Ngày không hợp lệ.");
    selected.setUTCDate(selected.getUTCDate() - (selected.getUTCDay() + 6) % 7);
    const startDate = selected.toISOString().slice(0, 10);
    const start = new Date(selected.getTime() - 7 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 7 * 86400000);
    const result = await Order.aggregate([
      { $match: { status: "completed" } },
      { $addFields: { revenueDate: { $ifNull: ["$completedAt", "$updatedAt"] } } },
      { $match: { revenueDate: { $gte: start, $lt: end } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$revenueDate", timezone: "Asia/Ho_Chi_Minh" } }, total: { $sum: "$total" }, orderCount: { $sum: 1 } } },
    ]);
    const days = Array.from({ length: 7 }, (_, index) => {
      const key = new Date(selected.getTime() + index * 86400000).toISOString().slice(0, 10);
      const found = result.find((day) => day._id === key);
      return { date: key, total: found?.total ?? 0, orderCount: found?.orderCount ?? 0 };
    });
    res.json({ startDate, endDate: days[6].date, total: days.reduce((sum, day) => sum + day.total, 0), orderCount: days.reduce((sum, day) => sum + day.orderCount, 0), days });
  }),
);
app.get(
  "/api/orders/:id",
  auth,
  wrap(async (req, res) => {
    if (!id(req.params.id)) return bad(res, "Mã đơn không hợp lệ.");
    const order = await Order.findOne({
      _id: req.params.id,
      ...(req.user.role === "admin" ? {} : { user: req.user._id }),
    });
    if (!order)
      return res.status(404).json({ message: "Không tìm thấy đơn hàng." });
    res.json(order);
  }),
);
app.patch(
  "/api/orders/:id/status",
  auth,
  admin,
  wrap(async (req, res) => {
    if (
      !id(req.params.id) ||
      !["preparing", "delivering", "completed", "cancelled"].includes(
        req.body?.status,
      )
    )
      return bad(res, "Trạng thái hoặc mã đơn không hợp lệ.");
    const previous = { preparing: "pending", delivering: "preparing", completed: "delivering", cancelled: "pending" };
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, status: previous[req.body.status] },
      { status: req.body.status, ...(req.body.status === "completed" ? { completedAt: new Date() } : {}) },
      { new: true, runValidators: true },
    );
    if (!order)
      return res.status(409).json({ message: "Không tìm thấy đơn hoặc trạng thái đã thay đổi." });
    res.json(order);
  }),
);
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError)
    return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ message: error.code === "LIMIT_FILE_SIZE" ? "Ảnh vượt quá 5 MB." : "Tệp tải lên không hợp lệ." });
  if (error.code === 11000)
    return res.status(409).json({ message: "Dữ liệu đã tồn tại." });
  if (error.type === "entity.parse.failed")
    return res.status(400).json({ message: "JSON không hợp lệ." });
  if (error.type === "entity.too.large")
    return res.status(413).json({ message: "Dữ liệu quá lớn." });
  console.error("Request failed:", error.name);
  res.status(500).json({ message: "Lỗi máy chủ." });
});
module.exports = app;
