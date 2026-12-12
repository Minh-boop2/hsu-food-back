const mongoose = require('mongoose');
module.exports = mongoose.model('Product', new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, default: '', maxlength: 2000 },
  price: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
  image: { type: String, default: '', maxlength: 2048 },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
  available: { type: Boolean, default: true }
}, { timestamps: true }));
