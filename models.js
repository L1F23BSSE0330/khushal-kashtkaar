const { Schema, model } = require('mongoose');
const id = ref => ({ type: Schema.Types.ObjectId, ref });
exports.User = model('User', new Schema({
  name: { type: String, required: true },
  phone: { type: String, required: true, unique: true, match: /^03\d{9}$/ },
  password: { type: String, required: true }, // v1.0 weakness: plain text (fixed in KKP1-1)
  role: { type: String, enum: ['farmer', 'owner'], default: 'farmer' },
  location: String, token: String }));
exports.Rate = model('Rate', new Schema({ crop: String, market: String, pricePer40kg: Number }, { timestamps: true }));
exports.Equipment = model('Equipment', new Schema({
  owner: id('User'), title: { type: String, required: true }, type: String,
  rentPerDay: { type: Number, required: true, min: 1 }, location: { type: String, required: true }, image: String }));
exports.Booking = model('Booking', new Schema({
  equipment: id('Equipment'), farmer: id('User'), from: Date, to: Date, total: Number,
  status: { type: String, enum: ['Pending', 'Active', 'Rejected', 'Completed'], default: 'Pending' } }));
