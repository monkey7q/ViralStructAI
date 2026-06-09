import { Composition } from "remotion";
import {
  TimelineVideoComposition,
  type TimelineVideoInputProps,
} from "./timeline-video";

const FPS = 30;
const WIDTH = 1080;
const HEIGHT = 1920;
const DEFAULT_DURATION_IN_FRAMES = 1500;

export function RemotionRoot() {
  return (
    <Composition
      id="timeline-video"
      component={TimelineVideoComposition}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
      durationInFrames={DEFAULT_DURATION_IN_FRAMES}
      defaultProps={{
        title: "AttentionCut Timeline Video",
        totalDurationMs: 50000,
        segments: [],
        cta: null,
      }}
      calculateMetadata={({ props }: { props: TimelineVideoInputProps }) => ({
        fps: FPS,
        width: WIDTH,
        height: HEIGHT,
        durationInFrames: Math.max(
          1,
          Math.ceil(((props.totalDurationMs ?? 50000) / 1000) * FPS),
        ),
      })}
    />
  );
}
