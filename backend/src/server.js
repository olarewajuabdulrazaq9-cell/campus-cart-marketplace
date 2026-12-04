import 'dotenv/config';
import { createApp } from './app.js';

const app = createApp();

if (process.env.VERCEL !== '1') {
  const port = Number(process.env.PORT || 4000);
  app.listen(port, () => console.log(`Campus Cart API listening on http://localhost:${port}`));
}

export default app;
