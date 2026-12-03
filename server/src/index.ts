import 'dotenv/config';
import { createServer } from './server';

const port = Number(process.env.PORT ?? 4000);
const origins = (process.env.CLIENT_ORIGIN ?? 'http://localhost:3000').split(',');

createServer(origins).httpServer.listen(port, () => {
  console.log(`High Stakes UNO server listening on :${port}`);
});
