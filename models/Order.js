const mongoose = require('mongoose');
const item = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  name: { type: String, required: true },
  price: { type: Number, required: true },
  quantity: { type: Number, required: true }
}, { _id: false });
module.exports = mongoose.model('Order', new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  recipient: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  address: { type: String, trim: true, maxlength: 300 },
  note: { type: String, default: '', maxlength: 500 },
  items: { type: [item], required: true },
  total: { type: Number, required: true },
  status: { type: String, enum: ['pending', 'preparing', 'delivering', 'completed', 'cancelled'], default: 'pending' },
  completedAt: { type: Date },
  fulfillment: { type: String, default: 'pickup' },
  payment: { type: String, default: 'cash_on_pickup' }
}, { timestamps: true }));
