# YouTube AI Quality Analyzer v2.0

Complete Chrome extension + secure Node.js backend using Gemini multimodal AI and the YouTube Data API.

## What it analyzes


- Spoken explanation and audio quality
- Sampled visuals, slides, code readability, framing, and editing
- Topic relevance, completeness, usefulness, freshness, and beginner friendliness
- Multilingual comments, including mixed English and Indian-language comments
- Timestamp-level strengths and concerns
- Confidence and evidence reliability

The API keys stay in `backend/.env`; they are never placed inside the inspectable Chrome extension.

## Requirements

- Google Chrome
- Node.js 20 or newer
- YouTube Data API v3 key
- Gemini API key from Google AI Studio

## Step 1: Configure backend

Open PowerShell in the project folder:

```powershell
cd backend
copy .env.example .env
notepad .env
```

Enter both keys:

```env
YOUTUBE_API_KEY=your_youtube_data_api_key
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash
PORT=8787
MAX_COMMENTS=120
CACHE_HOURS=72
EXTENSION_ACCESS_TOKEN=
```

For local testing, leave `EXTENSION_ACCESS_TOKEN` empty.

## Step 2: Start backend

```powershell
npm install
npm test
npm start
```

Keep the terminal open. Test this address in Chrome:

```text
http://localhost:8787/health
```

It must show `"ok": true`.

You may instead double-click `start-backend.bat` after creating and editing `.env`.

## Step 3: Load extension

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the `extension` folder.
5. Keep backend URL as `http://localhost:8787`.
6. Choose **Full multimodal AI**.
7. Click **Save settings**, then **Test backend**.
8. Refresh YouTube using `Ctrl + Shift + R`.

## Step 4: Analyze

Open a public YouTube video and click **AI Quality**. Full analysis may take several seconds or a few minutes. Results are cached for 72 hours by default.

## Modes

- **Full multimodal AI:** public video URL + audio + sampled visual stream + metadata + comments.
- **Quick AI comments:** metadata and multilingual comments only.
- **Automatic fallback:** when Gemini cannot access the public video, the backend retries with AI comment analysis and labels the result accordingly.

## Security

- Never place `GEMINI_API_KEY` or `YOUTUBE_API_KEY` in extension files.
- Never commit `backend/.env`.
- Before hosting publicly, set a strong `EXTENSION_ACCESS_TOKEN`, use HTTPS, and add user authentication and per-user usage limits.

## Cache

Cached reports are stored at:

```text
backend/data/cache.json
```

Use **Refresh analysis** to bypass cache, or clear it from extension settings.

## Backend endpoints

```text
GET    /health
POST   /api/analyze
DELETE /api/cache
```

Request body:

```json
{
  "videoId": "dQw4w9WgXcQ",
  "mode": "full",
  "forceRefresh": false
}
```

## Tests

```powershell
cd backend
npm test
npm run check
```

## Docker

```powershell
cd backend
copy .env.example .env
# Edit .env
docker compose up --build
```

## Limitations

- This is an AI quality estimate, not proof of factual correctness.
- Video models sample frames and can miss rapidly changing code or slides.
- Private, unlisted, age-restricted, regional, or inaccessible videos may use comment-only fallback.
- The backend does not download or store YouTube audiovisual content.
- Review current YouTube, Chrome Web Store, and Gemini policies before commercial publication.
