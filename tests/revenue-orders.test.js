const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const authPath = require.resolve("../middleware/auth");
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: {
  auth: (req, res, next) => { req.user = { role: req.headers["x-role"] || "user" }; next(); },
  admin: (req, res, next) => req.user.role === "admin" ? next() : res.status(403).json({ message: "Không có quyền quản trị." }),
} };
const Order = require("../models/Order");
let pipeline;
Order.aggregate = async (stages) => { pipeline = stages; return [{ _id: "2026-12-07", total: 50000, orderCount: 1 }]; };
const server = require("../app").listen(0);
after(() => server.close());
const request = (path, options = {}) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);

test("weekly revenue requires admin and returns seven Vietnam-local days", async () => {
  assert.equal((await request("/api/admin/revenue?date=2026-12-09")).status, 403);
  const response = await request("/api/admin/revenue?date=2026-12-09", { headers: { "x-role": "admin" } });
  const data = await response.json();
  assert.equal(data.startDate, "2026-12-07");
  assert.equal(data.endDate, "2026-12-13");
  assert.equal(data.days.length, 7);
  assert.equal(data.total, 50000);
  assert.equal(data.days[1].total, 0);
  assert.equal(pipeline[0].$match.status, "completed");
  assert.equal(pipeline[2].$match.revenueDate.$gte.toISOString(), "2026-12-06T17:00:00.000Z");
  assert.equal(pipeline[2].$match.revenueDate.$lt.toISOString(), "2026-12-13T17:00:00.000Z");
  assert.equal((await request("/api/admin/revenue?date=2026-02-30", { headers: { "x-role": "admin" } })).status, 400);
});

test("order validation identifies the missing delivery address", async () => {
  const response = await request("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ recipient: "Khach", phone: "0901234567", items: [] }) });
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /địa chỉ giao hàng/i);
});
