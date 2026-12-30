const fs = require('fs'), path = require('path'), crypto = require('crypto');
const express = require('express'), mongoose = require('mongoose');
const { User, Rate, Equipment, Booking } = require('./models');
const app = express();
app.use(express.json());

const pick = (o = {}, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, String(o[k])]));
const profile = u => ({ id: u._id, name: u.name, phone: u.phone, role: u.role, location: u.location });
async function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  req.user = token && await User.findOne({ token });
  if (!req.user) return res.status(401).json({ error: 'Please log in' });
  next();
}

app.get('/', (req, res) => res.send('Khushal Kashtkaar v1.0 is running'));
app.post('/api/register', async (req, res) => {
  const u = await User.create(pick(req.body, ['name', 'phone', 'password', 'role', 'location']));
  res.status(201).json(profile(u));
});
app.post('/api/login', async (req, res) => {
  const { phone, password } = pick(req.body, ['phone', 'password']);
  const u = phone && password && await User.findOne({ phone, password });
  if (!u) return res.status(401).json({ error: 'Wrong phone or password' });
  u.token = crypto.randomUUID(); await u.save();
  res.json({ token: u.token, user: profile(u) });
});
app.post('/api/logout', auth, async (req, res) => { req.user.token = null; await req.user.save(); res.json({ ok: true }); });
app.get('/api/profile', auth, (req, res) => res.json(profile(req.user)));
app.put('/api/profile', auth, async (req, res) => {
  Object.assign(req.user, pick(req.body, ['name', 'phone', 'location'])); await req.user.save();
  res.json(profile(req.user));
});

app.get('/api/mandi', async (req, res) => {
  const all = await Rate.find().lean(), q = String(req.query.crop || '').toLowerCase();
  res.json(all.filter(r => r.crop.toLowerCase().includes(q)));
});
app.get('/api/weather', async (req, res) => {
  const lat = Number(req.query.lat || 31.42), lon = Number(req.query.lon || 73.08);
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m&daily=precipitation_probability_max&timezone=auto`, { signal: AbortSignal.timeout(3000) });
  if (!r.ok) return res.status(502).json({ error: 'Weather unavailable' });
  res.json({ ...await r.json(), refreshedAt: new Date() });
});
app.get('/api/faqs', (req, res) => res.json({ contact: 'support@example.com', faqs: [
  { q: 'How do I rent a tractor?', a: 'Log in, open Machinery, pick one and send a booking request.' },
  { q: 'How do I list my equipment?', a: 'Register as an owner, then add the title, daily rent and location.' }] }));

app.get('/api/equipment', async (req, res) =>
  res.json(await Equipment.find(pick(req.query, ['location', 'type'])).populate('owner', 'name phone')));
app.post('/api/equipment', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ error: 'Owners only' });
  res.status(201).json(await Equipment.create({ ...pick(req.body, ['title', 'type', 'rentPerDay', 'location', 'image']), owner: req.user._id }));
});
app.post('/api/bookings', auth, async (req, res) => {
  if (req.user.role !== 'farmer') return res.status(403).json({ error: 'Farmers only' });
  const e = await Equipment.findById(String(req.body?.equipment));
  const from = new Date(req.body?.from), to = new Date(req.body?.to);
  if (!e || !(to >= from)) return res.status(400).json({ error: 'Check equipment id and dates' });
  const days = Math.floor((to - from) / 86400000) + 1;
  res.status(201).json(await Booking.create({ equipment: e._id, farmer: req.user._id, from, to, total: days * e.rentPerDay }));
});
app.get('/api/bookings', auth, async (req, res) => {
  const filter = req.user.role === 'owner'
    ? { equipment: { $in: await Equipment.find({ owner: req.user._id }).distinct('_id') } }
    : { farmer: req.user._id };
  res.json(await Booking.find(filter).populate('equipment', 'title').populate('farmer', 'name'));
});
app.patch('/api/bookings/:id', auth, async (req, res) => {
  const b = await Booking.findById(req.params.id).populate('equipment');
  const status = req.body?.status;
  if (!b || !b.equipment.owner.equals(req.user._id)) return res.status(404).json({ error: 'Not found' });
  if (b.status !== 'Pending' || !['Active', 'Rejected'].includes(status)) return res.status(400).json({ error: 'Not allowed' });
  b.status = status; await b.save(); res.json(b);
});
app.use((err, req, res, next) => res.status(400).json({ error: err.message }));

async function start() {
  let url = process.env.MONGO_URL;
  if (!url) { // local database saved in the data folder
    const { MongoMemoryServer } = require('mongodb-memory-server');
    const dbPath = path.join(__dirname, 'data'); fs.mkdirSync(dbPath, { recursive: true });
    url = (await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger' } })).getUri('kk');
  }
  await mongoose.connect(url);
  if (!await Rate.countDocuments()) await Rate.insertMany([
    { crop: 'Wheat', market: 'Sample Mandi', pricePer40kg: 1000 },
    { crop: 'Rice', market: 'Sample Mandi', pricePer40kg: 2000 }]); // dummy prices
  app.listen(3000, () => console.log('Open http://localhost:3000'));
}
start();
