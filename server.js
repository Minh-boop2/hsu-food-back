require('dotenv').config();

const mongoose = require('mongoose');
const dns = require('node:dns');
const app = require('./app');
const Reservation = require('./models/Reservation');

async function start() {
  if (!process.env.MONGODB_URI) {
    console.error('MongoDB connection failed: MONGODB_URI is not set.');
    process.exitCode = 1;
    return;
  }

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.error('Startup failed: JWT_SECRET must be at least 32 characters.');
    process.exitCode = 1;
    return;
  }

  try {
    try {
      await mongoose.connect(process.env.MONGODB_URI);
    } catch (error) {
      if (error.syscall !== 'querySrv' || !['ECONNREFUSED', 'ETIMEOUT', 'ESERVFAIL'].includes(error.code)) {
        throw error;
      }
      console.warn('MongoDB DNS lookup failed; retrying with public DNS servers.');
      dns.setServers(['1.1.1.1', '8.8.8.8']);
      await mongoose.connect(process.env.MONGODB_URI);
    }
    await Reservation.init();
  } catch (error) {
    console.error(`MongoDB connection failed${error.code ? ` (${error.code})` : ''}. Check your connection settings, DNS, and Atlas access.`);
    process.exitCode = 1;
    return;
  }

  console.log('MongoDB connected successfully.');
  const server = app.listen(process.env.PORT || 3000, () => {
    console.log(`Backend listening on port ${server.address().port}.`);
  });
  server.on('error', async () => {
    console.error('Backend failed to start listening.');
    await mongoose.disconnect();
    process.exitCode = 1;
  });
}

start();
