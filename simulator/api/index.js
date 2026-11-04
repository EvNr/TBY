// api/index.js: the Vercel entry point. Every /api request is routed here by vercel.json.
import { buildApp } from '../server/app.js';

export default buildApp();
