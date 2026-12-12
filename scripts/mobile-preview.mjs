// UI test server: no local environment files; browser fixtures intercept API calls.
import { createServer } from 'vite';
const server = await createServer({ envDir: false, server: { host: '127.0.0.1', port: 4179, strictPort: true } });
await server.listen();
