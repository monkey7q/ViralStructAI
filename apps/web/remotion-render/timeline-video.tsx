import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  OffthreadVideo,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export type TimelineRenderSegment = {
  index: number;
  label: string;
  scriptDraft: string;
  visualPlan: string;
  subtitleLines: string[];
  emphasis: "hook" | "pain" | "demo" | "benefit" | "cta" | "neutral";
  startFrame: number;
  durationInFrames: number;
  sourceStartFrame: number;
  sourceDurationInFrames: number;
  assetType: string | null;
  mediaUrl: string | null;
};

export type TimelineRenderCta = {
  startFrame: number;
  durationInFrames: number;
  scriptDraft: string;
  presentation?: string;
};

export type TimelineVideoInputProps = {
  title: string;
  totalDurationMs: number;
  segments: TimelineRenderSegment[];
  cta: TimelineRenderCta | null;
};

const EMPHASIS_COLORS: Record<TimelineRenderSegment["emphasis"], string> = {
  hook: "#2f73ff",
  pain: "#ef4444",
  demo: "#10b981",
  benefit: "#8b5cf6",
  cta: "#f59e0b",
  neutral: "#94a3b8",
};

const COPY = {
  subtitleFallback: "\u4fdd\u6301\u5f53\u524d\u7ed3\u6784\u8868\u8fbe",
  assetFallback: "\u7d20\u6750\u5f85\u8865\u4f4d",
  ctaFallback: "\u7acb\u5373\u884c\u52a8",
  ctaCaptionFallback: "\u4fdd\u7559\u7ed3\u5c3e\u884c\u52a8\u6307\u4ee4\uff0c\u987a\u52bf\u6536\u675f\u6574\u6761\u89c6\u9891\u8868\u8fbe\u3002",
} as const;

const styles: Record<string, React.CSSProperties> = {
  shell: {
    flex: 1,
    backgroundColor: "#050816",
    color: "#fff",
    fontFamily: "Microsoft YaHei, PingFang SC, sans-serif",
  },
  media: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  empty: {
    alignItems: "center",
    background: "linear-gradient(180deg, #0f172a 0%, #111827 100%)",
    display: "flex",
    fontSize: 42,
    fontWeight: 700,
    justifyContent: "center",
    letterSpacing: "0.04em",
  },
  gradient: {
    background:
      "linear-gradient(180deg, rgba(2,6,23,0.08) 0%, rgba(2,6,23,0.42) 42%, rgba(2,6,23,0.88) 100%)",
  },
  frame: {
    inset: 24,
    position: "absolute",
    borderRadius: 34,
    boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08)",
  },
  progressBar: {
    borderRadius: 999,
    height: 8,
    left: 52,
    position: "absolute",
    right: 52,
    top: 44,
  },
  bottom: {
    bottom: 0,
    display: "flex",
    flexDirection: "column",
    gap: 18,
    justifyContent: "flex-end",
    padding: "0 56px 72px",
    position: "absolute",
  },
  subtitleBox: {
    alignSelf: "stretch",
    background: "linear-gradient(180deg, rgba(11,15,28,0.22) 0%, rgba(11,15,28,0.64) 100%)",
    border: "1px solid rgba(255,255,255,0.1)",
    borderRadius: 28,
    padding: "20px 24px",
  },
  subtitleLine: {
    fontSize: 50,
    fontWeight: 900,
    letterSpacing: "0.01em",
    lineHeight: 1.24,
    textShadow: "0 10px 30px rgba(0,0,0,0.36)",
    whiteSpace: "pre-wrap",
  },
  ctaBox: {
    alignItems: "center",
    alignSelf: "center",
    borderRadius: 34,
    bottom: 88,
    boxShadow: "0 24px 60px rgba(37,99,235,0.34)",
    display: "flex",
    flexDirection: "column",
    gap: 14,
    justifyContent: "center",
    left: 64,
    minHeight: 154,
    padding: "28px 42px",
    position: "absolute",
    right: 64,
    textAlign: "center",
    whiteSpace: "pre-wrap",
  },
  ctaTitle: {
    fontSize: 50,
    fontWeight: 900,
    lineHeight: 1.2,
  },
  ctaCaption: {
    color: "rgba(255,255,255,0.84)",
    fontSize: 24,
    lineHeight: 1.5,
  },
};

const normalizeText = (value: string | null | undefined, fallback: string) =>
  typeof value === "string" && value.trim() ? value.trim() : fallback;

function renderSubtitleLines(lines: string[], emphasis: TimelineRenderSegment["emphasis"]) {
  const emphasisColor = EMPHASIS_COLORS[emphasis];

  return lines.map((line, index) => {
    const highlighted = index === 0;
    return (
      <div
        key={`${line}-${index}`}
        style={{
          ...styles.subtitleLine,
          color: highlighted ? emphasisColor : "#ffffff",
          opacity: highlighted ? 1 : 0.96,
        }}
      >
        {line}
      </div>
    );
  });
}

function SegmentLayer({ segment }: { segment: TimelineRenderSegment }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const entrance = spring({
    fps,
    frame,
    config: {
      damping: 18,
      stiffness: 120,
      mass: 0.8,
    },
  });

  const opacity = interpolate(
    frame,
    [0, 6, Math.max(segment.durationInFrames - 10, 10), segment.durationInFrames],
    [0, 1, 1, 0],
  );
  const translateY = interpolate(entrance, [0, 1], [34, 0]);
  const subtitleLines =
    segment.subtitleLines.length > 0 ? segment.subtitleLines : [COPY.subtitleFallback];
  const chipColor = EMPHASIS_COLORS[segment.emphasis];

  return (
    <AbsoluteFill style={styles.shell}>
      {segment.mediaUrl ? (
        segment.assetType === "image" ? (
          <Img src={segment.mediaUrl} style={styles.media} />
        ) : (
          <OffthreadVideo
            src={segment.mediaUrl}
            startFrom={segment.sourceStartFrame}
            endAt={segment.sourceStartFrame + segment.sourceDurationInFrames}
            style={styles.media}
          />
        )
      ) : (
        <AbsoluteFill style={styles.empty}>
          {normalizeText(segment.label, COPY.assetFallback)}
        </AbsoluteFill>
      )}
      <AbsoluteFill style={styles.gradient} />
      <div
        style={{
          ...styles.frame,
          border: `2px solid ${chipColor}22`,
        }}
      />
      <div
        style={{
          ...styles.progressBar,
          background: `linear-gradient(90deg, ${chipColor} 0%, ${chipColor}80 100%)`,
          opacity,
          transform: `scaleX(${interpolate(entrance, [0, 1], [0.88, 1])})`,
          transformOrigin: "left center",
        }}
      />
      <div
        style={{
          ...styles.bottom,
          opacity,
          transform: `translateY(${translateY}px)`,
        }}
      >
        <div style={styles.subtitleBox}>{renderSubtitleLines(subtitleLines, segment.emphasis)}</div>
      </div>
    </AbsoluteFill>
  );
}

function CtaLayer({ cta }: { cta: TimelineRenderCta }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({
    fps,
    frame,
    config: {
      damping: 16,
      stiffness: 160,
      mass: 0.7,
    },
  });

  return (
    <AbsoluteFill>
      <div
        style={{
          ...styles.ctaBox,
          background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
          opacity: pop,
          transform: `scale(${interpolate(pop, [0, 1], [0.92, 1])})`,
        }}
      >
        <div style={styles.ctaTitle}>{normalizeText(cta.scriptDraft, COPY.ctaFallback)}</div>
        <div style={styles.ctaCaption}>
          {normalizeText(cta.presentation, COPY.ctaCaptionFallback)}
        </div>
      </div>
    </AbsoluteFill>
  );
}

export function TimelineVideoComposition({
  segments,
  cta,
}: TimelineVideoInputProps) {
  return (
    <AbsoluteFill style={styles.shell}>
      {segments.map((segment) => (
        <Sequence
          key={`${segment.index}-${segment.startFrame}`}
          from={segment.startFrame}
          durationInFrames={segment.durationInFrames}
        >
          <SegmentLayer segment={segment} />
        </Sequence>
      ))}
      {cta ? (
        <Sequence from={cta.startFrame} durationInFrames={cta.durationInFrames}>
          <CtaLayer cta={cta} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
}
