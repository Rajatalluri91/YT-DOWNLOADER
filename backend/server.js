
const express = require("express");
const multer = require("multer");
const cors = require("cors");
const helmet = require("helmet");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { spawn } = require("child_process");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());

const allowedOrigins = (process.env.FRONTEND_ORIGIN || "")
  .split(",")
  .map(x => x.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    callback(new Error("Origin not allowed"));
  }
}));

app.use(express.json({ limit: "10kb" }));

const uploadDir = path.join(os.tmpdir(), "media-uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase());
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = [".mp4", ".mp3", ".m4a", ".wav", ".mov", ".webm"];

    if (!allowed.includes(ext)) {
      return cb(new Error("Unsupported file format"));
    }
    cb(null, true);
  }
});

function runFFmpeg(input, output) {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-y",
        "-i", input,
        "-vn",
        "-codec:a", "libmp3lame",
        "-b:a", "192k",
        output
      ]
    );

    let errorText = "";

    ffmpeg.stderr.on("data", data => {
      errorText += data.toString();
    });

    ffmpeg.on("error", reject);

    ffmpeg.on("close", code => {
      if (code === 0) resolve();
      else reject(new Error(errorText.slice(-1500) || "Conversion failed"));
    });
  });
}

app.get("/api/health", (req, res) => {
  res.json({ status: "online", service: "Media Downloader" });
});

app.post("/api/download", (req, res, next) => {
  upload.single("media")(req, res, async err => {
    if (err) return next(err);

    let input = req.file?.path;
    let output = input;
    let converted = false;

    try {
      if (!req.file) {
        return res.status(400).json({ error: "Please select a file" });
      }

      const format = req.body.format;
      const ext = path.extname(req.file.originalname).toLowerCase();

      if (format === "mp3") {
        if ([".mp3", ".m4a", ".wav"].includes(ext)) {
          if (ext === ".mp3") {
            output = input;
          } else {
            output = input + ".mp3";
            await runFFmpeg(input, output);
            converted = true;
          }
        } else {
          output = input + ".mp3";
          await runFFmpeg(input, output);
          converted = true;
        }
      } else if (format === "mp4") {
        if (![".mp4", ".mov", ".webm"].includes(ext)) {
          throw new Error("Please upload a video file");
        }
      } else {
        throw new Error("Select MP3 or MP4 format");
      }

      const filename = `media.${format}`;

      res.download(output, filename, () => {
        if (input) fs.rm(input, { force: true }, () => {});
        if (converted) fs.rm(output, { force: true }, () => {});
      });

    } catch (error) {
      if (input) fs.rm(input, { force: true }, () => {});
      if (converted) fs.rm(output, { force: true }, () => {});
      next(error);
    }
  });
});

app.use((err, req, res, next) => {
  console.error(err.message);
  if (res.headersSent) return next(err);

  res.status(400).json({
    error: err.message || "Something went wrong"
  });
});

app.listen(PORT, () => {
  console.log(`Media backend running on port ${PORT}`);
});

