const SPAM_PATTERNS = [/(?:https?:\/\/|www\.)/iu, /(?:subscribe to my|visit my channel|check out my|telegram|whatsapp|crypto giveaway|earn money)/iu, /(?:dm me|message me).{0,20}(?:telegram|whatsapp|instagram)/iu];
const LOW_VALUE_PATTERN = /^(?:nice|great|awesome|amazing|wow|good|thanks|thank you|first|love it|super|op|❤+|🔥+|👍+)[.! ]*$/iu;
export function normalizeComment(text) { return String(text || "").replace(/<[^>]*>/g, " ").normalize("NFKC").toLowerCase().replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim(); }
export function isLowValueOrSpam(text) { const n = normalizeComment(text); return n.length < 4 || LOW_VALUE_PATTERN.test(n) || SPAM_PATTERNS.some(p => p.test(n)) || /(.)\1{8,}/u.test(n); }
export function selectCommentsForAI(comments, limit = 120) {
  const seen = new Set(), cleaned = [];
  const boundedLimit = Number.isFinite(Number(limit)) ? Math.max(1, Math.floor(Number(limit))) : 120;
  for (const comment of Array.isArray(comments) ? comments : []) {
    if (!comment || typeof comment !== "object") continue;
    const normalized = normalizeComment(comment.text);
    if (!normalized || seen.has(normalized) || isLowValueOrSpam(normalized)) continue;
    seen.add(normalized);
    cleaned.push({ ...comment, text: String(comment.text || "").replace(/\s+/g, " ").trim().slice(0, 900), normalized });
  }
  cleaned.sort((a,b) => priority(b) - priority(a));
  return cleaned.slice(0, boundedLimit).map(({ normalized, ...comment }) => comment);
}
function priority(c) {
  const likeCount = Number(c.likeCount);
  const likes = Number.isFinite(likeCount) ? Math.log10(Math.max(0, likeCount)+1)*8 : 0;
  const detail = Math.min(12, String(c.text || "").length/45);
  const published = c.publishedAt ? new Date(c.publishedAt).getTime() : NaN;
  const recency = Number.isFinite(published) ? Math.max(0, Math.min(4, 4-(Date.now()-published)/(365*86400000))) : 0;
  return likes+detail+recency;
}
export function formatCommentsForPrompt(comments) {
  if (!Array.isArray(comments) || !comments.length) return "No public comments were available.";
  return comments.map((c,i) => {
    if (!c || typeof c !== "object") return null;
    const likes = Number.isFinite(Number(c.likeCount)) ? Number(c.likeCount) : 0;
    return `[${i+1}] likes=${likes}; date=${c.publishedAt ? String(c.publishedAt).slice(0,10) : "unknown"}; text=${JSON.stringify(String(c.text||""))}`;
  }).filter(Boolean).join("\n") || "No public comments were available.";
}
