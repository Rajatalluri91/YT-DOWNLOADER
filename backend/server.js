const express = require("express");
const multer = require("multer");
const cors = require("cors");
const helmet = require("helmet");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

const app = express();
const PORT = process.env.PORT || 3000;
const allowedOrigins = (process.env.FRONTEND_ORIGIN || "")
  .split(",").map(s => s.trim()).filter(Boolean);

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin not allowed"));
  },
  exposedHeaders: ["Content-Disposition"]
}));
app.use(express.json({ limit: "10kb" }));

function youtubeId(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "youtu.be") return u.pathname.split("/").filter(Boolean)[0] || null;
  if (host === "youtube.com" || host.endsWith(".youtube.com")) {
    if (u.pathname === "/watch") return u.searchParams.get("v");
    const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }
  return null;
}

app.get("/api/health", (req, res) => {
  res.json({ status: "online", service: "YT Downloader media tools" });
});

app.get("/api/youtube-info", async (req, res) => {
  const id = youtubeId(String(req.query.url || ""));
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) {
    return res.status(400).json({ error: "Valid YouTube video URL required." });
  }
  try {
    const target = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
    const response = await fetch(target, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return res.status(404).json({ error: "Video details unavailable. The video may be private or unavailable." });
    const data = await response.json();
    res.json({
      title: data.title,
      author_name: data.author_name,
      thumbnail_url: data.thumbnail_url,
      provider_name: data.provider_name
    });
  } catch (e) {
    res.status(502).json({ error: "Could not retrieve YouTube preview details." });
  }
});

const uploadDir = path.join(os.tmpdir(), "yt-downloader-uploads");
fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase())
});
const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024, files: 1 },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = [".mp4", ".mp3", ".m4a", ".wav", ".mov", ".webm"];
    if (!allowed.includes(ext)) return cb(new Error("Unsupported file type."));
    cb(null, true);
  }
});

function ffmpeg(input, output) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.env.FFMPEG_PATH || "ffmpeg", [
      "-nostdin", "-y", "-i", input, "-vn",
      "-codec:a", "libmp3lame", "-b:a", "192k", output
    ]);
    let err = "";
    p.stderr.on("data", d => { err += d.toString(); });
    p.on("error", reject);
    p.on("close", code => code === 0 ? resolve() : reject(new Error(err.slice(-1200) || "FFmpeg conversion failed")));
  });
}

app.post("/api/convert", (req, res, next) => {
  upload.single("media")(req, res, async err => {
    if (err) return next(err);
    if (!req.file) return res.status(400).json({ error: "Please upload a media file." });

    const input = req.file.path;
    const ext = path.extname(req.file.originalname).toLowerCase();
    const format = String(req.body.format || "");
    let output = input;
    let removeOutput = false;

    try {
      if (format === "mp4") {
        if (ext !== ".mp4") throw new Error("MP4 output currently accepts MP4 input only.");
        res.download(input, "video.mp4", () => fs.rm(input, { force: true }, () => {}));
        return;
      }
      if (format !== "mp3") throw new Error("Choose MP3 or MP4.");
      if (ext === ".mp3") {
        res.download(input, "audio.mp3", () => fs.rm(input, { force: true }, () => {}));
        return;
      }
      output = input + ".mp3";
      await ffmpeg(input, output);
      removeOutput = true;
      res.download(output, "audio.mp3", () => {
        fs.rm(input, { force: true }, () => {});
        if (removeOutput) fs.rm(output, { force: true }, () => {});
      });
    } catch (e) {
      fs.rm(input, { force: true }, () => {});
      if (removeOutput) fs.rm(output, { force: true }, () => {});
      next(e);
    }
  });
});

app.use((err, req, res, next) => {
  console.error(err.message);
  if (res.headersSent) return next(err);
  res.status(err.message === "Origin not allowed" ? 403 : 400).json({ error: err.message || "Request failed." });
});

app.listen(PORT, () => console.log(`Backend listening on ${PORT}`));
