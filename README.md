# YT-DOWNLOADER

A GitHub Pages frontend with a Node.js backend for:
- Public YouTube video metadata preview (title, channel, thumbnail) using YouTube oEmbed.
- Opening the video on YouTube.
- Converting user-owned/authorized media uploads to MP3 with FFmpeg.
- Downloading an uploaded MP4 without re-encoding.

## Important YouTube limitation
This project does **not** extract or download YouTube video/audio streams. Use YouTube's official download options where available. For your own uploaded videos, use YouTube Studio to download the original file, then upload that file to this converter.

## Repository layout
- `index.html` — GitHub Pages frontend
- `backend/server.js` — Express API
- `backend/package.json` — Node dependencies
- `backend/Dockerfile` — FFmpeg-enabled deployment image

## Deploy backend on Render
1. Push this repository to GitHub.
2. In Render, create **New > Web Service**, connect the repository.
3. Set **Root Directory** to `backend`.
4. Set **Runtime** to Docker.
5. Add environment variable:
   - `FRONTEND_ORIGIN=https://rajatalluri91.github.io`
6. Deploy and copy the service URL, e.g. `https://your-service.onrender.com`.
7. In `index.html`, replace:
   `https://YOUR-BACKEND.onrender.com`
   with your real Render URL.
8. Commit the updated `index.html` to GitHub.

## Verify backend
Open `https://YOUR-BACKEND.onrender.com/api/health`.
Expected response:
`{"status":"online","service":"YT Downloader media tools"}`

## GitHub Pages
Repository Settings > Pages > Deploy from a branch > `main` > `/ (root)`.

## Notes
- Upload limit: 500 MB (host memory/disk limits may require a lower limit).
- Temporary uploads are deleted after the response.
- For public production use, add authentication, per-IP rate limiting, request quotas, and stronger upload scanning.
- Render free instances may sleep and have ephemeral storage.
