const mongoose = require("mongoose");

module.exports = mongoose.model("Image", new mongoose.Schema({
  data: { type: Buffer, required: true },
  contentType: { type: String, required: true, enum: ["image/jpeg", "image/png", "image/webp"] },
}, { timestamps: true }));
