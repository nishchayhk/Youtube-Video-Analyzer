import "dotenv/config";
function numberEnv(name, fallback, min, max) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}
export const config = Object.freeze({
  port: numberEnv("PORT", 8787, 1, 65535),
  youtubeApiKey: String(process.env.YOUTUBE_API_KEY || "").trim(),
  geminiApiKey: String(process.env.GEMINI_API_KEY || "").trim(),
  geminiModel: String(process.env.GEMINI_MODEL || "gemini-3.5-flash").trim(),
  maxComments: numberEnv("MAX_COMMENTS", 120, 20, 300),
  cacheHours: numberEnv("CACHE_HOURS", 72, 1, 720),
  extensionAccessToken: String(process.env.EXTENSION_ACCESS_TOKEN || "").trim(),
  allowedOrigins: String(process.env.ALLOWED_ORIGINS || "").split(",").map(v => v.trim()).filter(Boolean)
});
export function assertRequiredConfig() {
  const missing = [];
  if (!config.youtubeApiKey) missing.push("YOUTUBE_API_KEY");
  if (!config.geminiApiKey) missing.push("GEMINI_API_KEY");
  return missing;
}
