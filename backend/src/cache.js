import fs from "node:fs/promises";
import path from "node:path";
export class JsonFileCache {
  constructor(filePath, ttlMs) { this.filePath = filePath; this.ttlMs = ttlMs; this.loaded = false; this.entries = {}; this.writeQueue = Promise.resolve(); }
  async load() { if (this.loaded) return; this.loaded = true; try { this.entries = JSON.parse(await fs.readFile(this.filePath, "utf8")) || {}; } catch (e) { if (e?.code !== "ENOENT") console.warn("Cache load warning:", e.message); this.entries = {}; } }
  async get(key) { await this.load(); const entry = this.entries[key]; if (!entry) return null; if (Date.now() - Number(entry.cachedAt || 0) > this.ttlMs) { delete this.entries[key]; await this.persist(); return null; } return entry.value; }
  async set(key, value) { await this.load(); this.entries[key] = { cachedAt: Date.now(), value }; await this.persist(); }
  async clear() { await this.load(); this.entries = {}; await this.persist(); }
  async persist() { this.writeQueue = this.writeQueue.then(async () => { await fs.mkdir(path.dirname(this.filePath), { recursive: true }); const tmp = `${this.filePath}.tmp`; await fs.writeFile(tmp, JSON.stringify(this.entries, null, 2), "utf8"); await fs.rename(tmp, this.filePath); }); return this.writeQueue; }
}
