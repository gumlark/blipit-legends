import { spawnSync } from "node:child_process";
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const usage = "node frames.mjs CLIP --from SECONDS --to SECONDS --out NEW_DIRECTORY [--fps 6]";
const limit = 48;

function run(command, args, cwd) {
  const env = { ...process.env };
  delete env.FFREPORT;
  const result = spawnSync(command, args, {
    env,
    cwd,
    encoding: "utf8",
    windowsHide: true,
    timeout: 20000,
    killSignal: "SIGKILL",
    maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error?.code === "ENOENT") throw Error(`${command} is required on PATH`);
  if (result.error) throw Error(`${command} stopped (${result.error.code}). Try a shorter clip.`);
  if (result.status !== 0 && /No filtered frames for output stream/.test(result.stderr))
    throw Error("No frames in this interval");
  if (result.status !== 0)
    throw Error(`${command} failed. Check the input, permissions and codec support.`);
  return result;
}

function local(path) {
  if (!path || /^[\\/]{2}|:/.test(path.replace(/^[A-Za-z]:[\\/]/, "/")))
    throw Error("Provide local paths only");
  return resolve(path);
}

function main() {
  const string = { type: "string" };
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { from: string, to: string, fps: string, out: string, help: { type: "boolean" } },
  });
  if (values.help) return console.log(usage);
  if (positionals.length !== 1 || !values.out || !values.from || !values.to) throw Error(usage);
  const [from, to, fps] = [values.from, values.to, values.fps ?? "6"].map((s) =>
    /^(?:\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN,
  );
  const count = (to - from) * fps;
  if (
    ![from, to, fps].every(Number.isFinite) ||
    from < 0 ||
    to <= from ||
    to - from > 30 ||
    fps < 1 ||
    fps > 60 ||
    count > limit + 1e-8
  )
    throw Error("Use a positive interval of at most 30 seconds, 1–60 fps and at most 48 frames");

  const path = local(positionals[0]);
  if (!lstatSync(path).isFile()) throw Error("Input must be a regular file");
  const clip = local(realpathSync(path));
  const format = new Map([
    [".mp4", "mov"],
    [".mov", "mov"],
    [".webm", "matroska"],
  ]).get(extname(clip).toLowerCase());
  if (!format) throw Error("Use a local MP4, MOV or WebM");
  const dest = local(values.out);
  const out = join(local(realpathSync(dirname(dest))), basename(dest));
  // Force a media demuxer, disable network protocols and never invoke a shell.
  const input = ["-protocol_whitelist", "file", "-f", format];
  const metadata = run("ffprobe", [
    "-v",
    "error",
    ...input,
    "-select_streams",
    "V:0",
    "-show_entries",
    "stream=index,codec_name,width,height,avg_frame_rate:format=start_time,duration",
    "-of",
    "json",
    clip,
  ]);
  const { streams, format: info } = JSON.parse(metadata.stdout);
  const video = streams?.[0];
  const origin = Number(info?.start_time);
  if (!video || !Number.isFinite(origin)) throw Error("No timed video stream found");
  if (from >= Number(info.duration)) throw Error("Requested start is beyond the clip");

  // -copyts preserves the source clock after input seeking. The selection
  // uses its exact window and trim stops decoding just beyond it, allowing
  // for endpoints between ticks of the video time base.
  const first = origin + from;
  const last = origin + to;
  const slot = (clock) => `floor((${clock}-(${first})+1e-8)*${fps})`;
  // Take the first real frame in each occupied time slot. An fps conversion
  // would duplicate frames and replace the timestamps we need to inspect.
  const filter = [
    `trim=end=${last + 1}`,
    `select='gte(t,${first})*lt(t,${last})*(isnan(prev_selected_t)+gt(${slot("t")},${slot("prev_selected_t")}))'`,
    "scale='min(iw,960)':'min(ih,720)':force_original_aspect_ratio=decrease:force_divisible_by=2:out_range=full",
    "showinfo=checksum=0",
  ].join(",");
  mkdirSync(out, { mode: 0o700 });
  try {
    const decoder =
      "-hide_banner -nostdin -nostats -n -xerror -copyts -threads 1 -filter_threads 1";
    const { stderr } = run(
      "ffmpeg",
      [
        ...decoder.split(" "),
        "-max_pixels",
        "16777216",
        "-ss",
        String(from),
        ...input,
        "-i",
        clip,
        "-map",
        `0:${video.index}`,
        "-an",
        "-sn",
        "-dn",
        "-vf",
        filter,
        "-fps_mode",
        "passthrough",
        "-frames:v",
        String(limit),
        "-threads",
        "1",
        "-pix_fmt",
        "yuvj420p",
        "-q:v",
        "2",
        "frame-%03d.jpg",
      ],
      out,
    );
    const files = readdirSync(out)
      .filter((name) => /^frame-\d{3}\.jpg$/.test(name))
      .sort();
    if (!files.length) throw Error("No frames in this interval");
    const bases = [
      ...stderr.matchAll(/^\[Parsed_showinfo_\d+ [^\]]+\]\s+config in time_base:\s*(\d+)\/(\d+)/gm),
    ];
    const stamps = [
      ...stderr.matchAll(/^\[Parsed_showinfo_\d+ [^\]]+\]\s+n:\s*(\d+)\s+pts:\s*(-?\d+)\s/gm),
    ];
    if (bases.length !== 1 || stamps.length !== files.length)
      throw Error("Cannot match frames to a single source clock");
    const [, num, den] = bases[0];
    const frames = files.map((file, i) => {
      const pts = Number(stamps[i][2]);
      const seconds = (pts * Number(num)) / Number(den) - origin;
      if (
        Number(stamps[i][1]) !== i ||
        !Number.isSafeInteger(pts) ||
        !Number.isFinite(seconds) ||
        seconds < from - 1e-7 ||
        seconds >= to + 1e-7
      )
        throw Error("Unexpected presentation timestamp");
      return { file, pts, seconds: Number(seconds.toFixed(9)) };
    });
    const manifest = {
      clip: basename(clip),
      video,
      origin,
      timeBase: `${num}/${den}`,
      requested: { from, to, fps },
      frames,
    };
    writeFileSync(join(out, "frames.json"), JSON.stringify(manifest, null, 2) + "\n", {
      flag: "wx",
    });
    console.log(`${frames.length} frames in ${out}`);
  } catch (error) {
    // Only this invocation could have created this directory. Never recurse.
    for (const name of readdirSync(out)) {
      if (/^(frame-\d{3}\.jpg|frames\.json)$/.test(name)) unlinkSync(join(out, name));
    }
    rmdirSync(out);
    throw error;
  }
}

try {
  main();
} catch (error) {
  console.error("Video review failed.", error.message);
  process.exitCode = 1;
}
