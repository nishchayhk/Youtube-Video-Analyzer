import { createApp } from "./app.js";
import { config, assertRequiredConfig } from "./config.js";
const missing=assertRequiredConfig();if(missing.length){console.warn(`Backend started, but configuration is missing: ${missing.join(", ")}`);console.warn("Copy .env.example to .env and add your API keys.");}
const server=createApp().listen(config.port,"0.0.0.0",()=>{console.log(`YouTube AI Quality Analyzer backend running at http://localhost:${config.port}`);console.log(`Gemini model: ${config.geminiModel}`);});
function shutdown(signal){console.log(`${signal} received. Closing server...`);server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),5000).unref();}
process.on("SIGINT",()=>shutdown("SIGINT"));process.on("SIGTERM",()=>shutdown("SIGTERM"));
