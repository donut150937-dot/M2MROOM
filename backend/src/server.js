import { config } from './config.js';
import { createApp } from './app.js';
import { prisma } from './db.js';
import { startSweeper } from './services/sweep.js';

const app = createApp();
app.listen(config.port, () => {
  console.log(`[api] HotelHub API running at http://localhost:${config.port}/api`);
});
startSweeper(prisma);
