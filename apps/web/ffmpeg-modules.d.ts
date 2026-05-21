declare module "ffmpeg-static" {
  const ffmpegPath: string | null;
  export default ffmpegPath;
}

declare module "ffprobe-static" {
  const ffprobeStatic: {
    path: string | null;
  };

  export default ffprobeStatic;
}
