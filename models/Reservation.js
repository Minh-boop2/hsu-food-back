const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  guests: { type: Number, required: true, min: 1, max: 100 },
  time: { type: Date, required: true },
  status: { type: String, enum: ["booked", "arrived", "completed", "cancelled"], default: "booked", required: true },
}, { timestamps: true });
schema.index({ time: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["booked", "arrived"] } } });
module.exports = mongoose.model("Reservation", schema);
