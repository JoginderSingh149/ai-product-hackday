import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { createApp } from './server.mjs'; import { makeFeedback } from './feedback.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), port = +(process.env.PORT ?? 8770), feedback = makeFeedback();
const vendorDir = process.env.UHM_NODE_MODULES; // optional: an existing install of Uhm outside this project
createApp({ dbPath: path.join(here, 'data', 'interviewmirror.db'), feedback, hosts: [`localhost:${port}`, `127.0.0.1:${port}`], ...(vendorDir && { vendorDir }) })
  .listen(port, '127.0.0.1', () => console.log(`InterviewMirror: http://localhost:${port}  AI feedback: ${feedback ? 'on' : 'off (no GROQ_API_KEY)'}`));
