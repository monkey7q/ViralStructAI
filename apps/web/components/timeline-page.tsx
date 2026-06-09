"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Skeleton, Tag, Typography } from "tdesign-react";
import { CheckCircleFilledIcon, PlayCircleIcon, VideoIcon } from "tdesign-icons-react";
import { AppShell } from "@/components/ui/app-shell";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { SectionCard } from "@/components/ui/section-card";
import { Sidebar } from "@/components/ui/sidebar";

type PlainObject = Record<string, unknown>;

type DashboardContext = {
  projectId?: string | null;
  referenceVideoId?: string | null;
  generationVersionId?: string | null;
};

type ProjectRecord = { id: string; name: string };
type ReferenceVideoRecord = { id: string; fileName: string };
type TemplateRecord = { id: string; name?: string };
type AssetRecord = {
  id: string;
  fileName: string;
  assetType?: string;
  previewUrl?: string | null;
};

type GenerationVersionRecord = {
  id: string;
  versionType?: string;
  generationStrategy?: string;
  status?: string;
  updatedAt?: string;
};

type TimelineSegment = {
  index: number;
  label: string;
  startMs: number;
  durationMs: number;
  assetId: string | null;
  sourceStartMs?: number;
  sourceDurationMs?: number;
  subtitleLines?: string[];
  scriptDraft: string;
  gapHandling?: {
    status?: string;
    method?: string;
  };
};

type TimelinePlanRecord = {
  timelineSegments?: TimelineSegment[];
  renderHints?: {
    subtitleStyle?: string;
    transitionStyle?: string;
    emotionTone?: string;
    ctaPresentation?: string;
    notes?: string[];
  } | null;
  generationVersionId?: string;
  status?: string;
  updatedAt?: string;
};

type RenderedVideoRecord = {
  status: "missing" | "processing" | "ready" | "failed";
  videoUrl?: string | null;
  updatedAt?: string | null;
  task?: {
    id: string;
    status: string;
    stage?: string | null;
    message?: string | null;
    updatedAt?: string;
  } | null;
};

type TimelineCard = {
  id: string;
  title: string;
  purpose: string;
  duration: string;
  range: string;
  previewUrl: string | null;
  segment: TimelineSegment;
  color: "blue" | "green" | "purple" | "orange" | "pink" | "red";
};

const COPY = {
  breadcrumbsRoot: "\u65f6\u95f4\u7ebf",
  breadcrumbsProject: "\u9879\u76ee\u65f6\u95f4\u7ebf",
  noVersion: "\u672a\u9009\u62e9\u7248\u672c",
  pageTitle: "\u6700\u7ec8\u6210\u7247\u843d\u5730",
  pageSubtitle:
    "\u5f53\u524d\u9875\u9762\u53ea\u5c55\u793a\u4f60\u5df2\u9009\u62e9\u7248\u672c\u7684\u65f6\u95f4\u7ebf\u4e0e\u6210\u7247\u7ed3\u679c\uff0c\u5207\u6362\u7248\u672c\u540e\uff0c\u8fd9\u91cc\u7684\u7ed3\u6784\u6bb5\u548c\u6700\u7ec8\u89c6\u9891\u90fd\u4f1a\u540c\u6b65\u5230\u5bf9\u5e94\u7248\u672c\u3002",
  noProject: "\u672a\u9009\u62e9\u9879\u76ee",
  noUpload: "\u672a\u4e0a\u4f20",
  noTemplate: "\u672a\u751f\u6210\u6a21\u677f",
  timelineUpdated: "\u65f6\u95f4\u7ebf\u66f4\u65b0",
  referenceVideo: "\u53c2\u8003\u89c6\u9891",
  template: "\u6a21\u677f",
  currentVersion: "\u5f53\u524d\u7248\u672c",
  buildVideo: "\u751f\u6210\u5f53\u524d\u7248\u672c\u6210\u7247",
  rebuildVideo: "\u91cd\u65b0\u751f\u6210\u5f53\u524d\u7248\u672c\u6210\u7247",
  finalVideo: "\u6700\u7ec8\u6210\u7247",
  renderReadyTitle: "\u5f53\u524d\u7248\u672c\u6210\u7247\u5df2\u751f\u6210",
  renderReadyBody:
    "\u6210\u7247\u53ea\u5bf9\u5e94\u5f53\u524d\u9009\u4e2d\u7684\u7248\u672c\u65b9\u6848\uff0c\u5207\u6362\u7248\u672c\u540e\u4f1a\u91cd\u65b0\u8bfb\u53d6\u5bf9\u5e94\u7684\u65f6\u95f4\u7ebf\u4e0e\u6210\u7247\u7ed3\u679c\u3002",
  updateTime: "\u66f4\u65b0\u65f6\u95f4",
  renderProcessingTitle: "\u6b63\u5728\u6e32\u67d3\u5f53\u524d\u7248\u672c\u6210\u7247",
  renderProcessingBody: "\u7cfb\u7edf\u6b63\u5728\u6309\u5f53\u524d\u7248\u672c\u6e32\u67d3\u6210\u7247\uff0c\u9875\u9762\u4f1a\u81ea\u52a8\u5237\u65b0\u3002",
  renderFailedTitle: "\u5f53\u524d\u7248\u672c\u6210\u7247\u6e32\u67d3\u5931\u8d25",
  renderFailedBody: "\u672c\u6b21\u6e32\u67d3\u672a\u6210\u529f\u5b8c\u6210\uff0c\u53ef\u4ee5\u91cd\u65b0\u53d1\u8d77\u3002",
  renderMissingTitle: "\u5f53\u524d\u7248\u672c\u5c1a\u672a\u751f\u6210\u6210\u7247",
  renderMissingBody:
    "\u65f6\u95f4\u7ebf\u51c6\u5907\u5b8c\u6210\u540e\uff0c\u70b9\u51fb\u4e0a\u65b9\u6309\u94ae\u5373\u53ef\u6309\u5f53\u524d\u6240\u9009\u7248\u672c\u751f\u6210\u5bf9\u5e94\u6210\u7247\u3002",
  segmentList: "\u7ed3\u6784\u6bb5\u5217\u8868",
  noTimelineTitle: "\u5f53\u524d\u7248\u672c\u8fd8\u6ca1\u6709\u65f6\u95f4\u7ebf",
  noTimelineBody:
    "\u7cfb\u7edf\u4f1a\u81ea\u52a8\u6309\u4f60\u5f53\u524d\u9009\u4e2d\u7684\u7248\u672c\u751f\u6210\u65f6\u95f4\u7ebf\uff0c\u5b8c\u6210\u540e\u8fd9\u91cc\u4f1a\u5c55\u793a\u7ed3\u6784\u6bb5\u5217\u8868\u3002",
  detailTitle: "\u7ed3\u6784\u6bb5\u8be6\u60c5",
  noDetailTitle: "\u6682\u65e0\u7ed3\u6784\u6bb5\u8be6\u60c5",
  noDetailBody:
    "\u5f53\u524d\u7248\u672c\u65f6\u95f4\u7ebf\u751f\u6210\u5b8c\u6210\u540e\uff0c\u8fd9\u91cc\u4f1a\u5c55\u793a\u6bcf\u4e00\u6bb5\u7684\u7d20\u6750\u548c\u6210\u7247\u843d\u5730\u65b9\u5f0f\u3002",
  assetPanel: "\u5f53\u524d\u4f7f\u7528\u7d20\u6750",
  noAssetPreview: "\u6682\u65e0\u53ef\u9884\u89c8\u7d20\u6750",
  unmappedAsset: "\u672a\u6620\u5c04\u7d20\u6750",
  imageAsset: "\u56fe\u7247\u7d20\u6750",
  videoAsset: "\u89c6\u9891\u7d20\u6750",
  assetId: "\u6620\u5c04\u7d20\u6750 ID",
  clipDuration: "\u7247\u6bb5\u65f6\u957f",
  contentPanel: "\u6210\u7247\u6587\u6848",
  noScript: "\u6682\u65e0\u811a\u672c",
  subtitlePrefix: "\u4e0a\u5c4f\u5b57\u5e55",
  purposePanel: "\u6bb5\u843d\u4f5c\u7528",
  tagLabel: "\u7ed3\u6784\u6807\u7b7e",
  rulesPanel: "\u9002\u914d\u89c4\u5219",
  noRulesTitle: "\u6682\u65e0\u9002\u914d\u89c4\u5219",
  noRulesBody: "\u5f53\u524d\u7ed3\u6784\u6bb5\u6682\u65f6\u6ca1\u6709\u989d\u5916\u8bf4\u660e\u3002",
  stylePanel: "\u5305\u88c5\u8fc1\u79fb\u63d0\u793a",
  noStyleTitle: "\u6682\u65e0\u5305\u88c5\u63d0\u793a",
  noStyleBody: "\u5f53\u524d\u7248\u672c\u6682\u672a\u4ea7\u51fa\u989d\u5916\u5305\u88c5\u98ce\u683c\u8bf4\u660e\u3002",
  ensureTimeline: "\u6b63\u5728\u6309\u5f53\u524d\u6240\u9009\u7248\u672c\u751f\u6210\u65f6\u95f4\u7ebf\uff0c\u5b8c\u6210\u540e\u4f1a\u81ea\u52a8\u5237\u65b0\u3002",
  loadFailed: "\u65f6\u95f4\u7ebf\u6570\u636e\u52a0\u8f7d\u5931\u8d25",
  noVersionContext: "\u5f53\u524d\u6ca1\u6709\u53ef\u7528\u7684\u7248\u672c\u4e0a\u4e0b\u6587\uff0c\u65e0\u6cd5\u751f\u6210\u6210\u7247\u3002",
  timelineNotReady: "\u5f53\u524d\u7248\u672c\u7684\u65f6\u95f4\u7ebf\u8fd8\u672a\u51c6\u5907\u597d\uff0c\u8bf7\u7a0d\u540e\u81ea\u52a8\u5237\u65b0\u5b8c\u6210\u3002",
  renderQueued: "\u5df2\u6309{version}\u53d1\u8d77\u6210\u7247\u6e32\u67d3\uff0c\u9875\u9762\u4f1a\u81ea\u52a8\u5237\u65b0\u72b6\u6001\u3002",
  renderFailed: "\u6210\u7247\u751f\u6210\u5931\u8d25",
} as const;

const VERSION_META: Record<string, string> = {
  balanced_v1: "\u7248\u672c A \u00b7 \u5e73\u8861\u7248",
  reuse_first_v1: "\u7248\u672c B \u00b7 \u590d\u7528\u4f18\u5148",
  conversion_first_v1: "\u7248\u672c C \u00b7 \u8f6c\u5316\u4f18\u5148",
};

const SEGMENT_COLOR_MAP = ["blue", "green", "purple", "orange", "pink", "red"] as const;

function asObject(value: unknown): PlainObject {
  return value && typeof value === "object" ? (value as PlainObject) : {};
}

function asArray<T = unknown>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function text(value: unknown, fallback = "-") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function formatDateTime(value: unknown, fallback = "-") {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date).replace(/\//g, "-");
}

function msToClock(ms: number) {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function secondsLabel(ms: number) {
  return `${Math.round(ms / 1000)} \u79d2`;
}

function versionTitle(version: GenerationVersionRecord | null) {
  if (!version) return COPY.noVersion;
  const versionType = text(version.versionType, "");
  return VERSION_META[versionType] ?? text(version.generationStrategy, versionType || COPY.noVersion);
}

function mapSegmentTitle(label: string) {
  const lower = label.toLowerCase();
  if (lower.includes("hook") || label.includes("\u5f00\u7bc7") || label.includes("\u5f00\u573a")) return "\u5f00\u573a\u94a9\u5b50";
  if (lower.includes("pain") || label.includes("\u75db\u70b9") || label.includes("\u77db\u76fe") || label.includes("\u51b2\u7a81")) return "\u51b2\u7a81\u5f15\u5165";
  if (lower.includes("product") || label.includes("\u5356\u70b9") || label.includes("\u690d\u5165")) return "\u5356\u70b9\u690d\u5165";
  if (lower.includes("usage") || lower.includes("demo") || label.includes("\u6f14\u793a")) return "\u4f7f\u7528\u5c55\u793a";
  if (lower.includes("benefit") || label.includes("\u4f18\u52bf") || label.includes("\u5229\u76ca")) return "\u5229\u76ca\u5f3a\u5316";
  if (lower.includes("cta") || label.includes("\u4ef7\u683c") || label.includes("\u6536\u53e3") || label.includes("\u8f6c\u5316")) return "\u8f6c\u5316\u6536\u53e3";
  return label || "\u7ed3\u6784\u6bb5";
}

function mapSegmentPurpose(label: string) {
  const lower = label.toLowerCase();
  if (lower.includes("hook") || label.includes("\u5f00\u7bc7") || label.includes("\u5f00\u573a")) return "\u5148\u628a\u6ce8\u610f\u529b\u6293\u4f4f";
  if (lower.includes("pain") || label.includes("\u75db\u70b9") || label.includes("\u77db\u76fe") || label.includes("\u51b2\u7a81")) return "\u628a\u60c5\u7eea\u548c\u95ee\u9898\u6298\u8d77\u6765";
  if (lower.includes("product") || label.includes("\u5356\u70b9") || label.includes("\u690d\u5165")) return "\u81ea\u7136\u5e26\u51fa\u4ea7\u54c1\u4ef7\u503c";
  if (lower.includes("usage") || lower.includes("demo") || label.includes("\u6f14\u793a")) return "\u8ba9\u4f7f\u7528\u611f\u66f4\u5177\u4f53";
  if (lower.includes("benefit") || label.includes("\u4f18\u52bf") || label.includes("\u5229\u76ca")) return "\u5f3a\u5316\u8bb0\u5fc6\u70b9\u548c\u597d\u611f";
  if (lower.includes("cta") || label.includes("\u4ef7\u683c") || label.includes("\u6536\u53e3") || label.includes("\u8f6c\u5316")) return "\u628a\u52a8\u4f5c\u6536\u56de\u5230\u8f6c\u5316";
  return "\u627f\u63a5\u5f53\u524d\u7ed3\u6784\u63a8\u8fdb";
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = (await response.json().catch(() => null)) as PlainObject | null;
  if (!response.ok) {
    const error = asObject(payload?.error);
    throw new Error(text(error.message, response.statusText));
  }
  return payload as T;
}

async function requestOptional<T>(url: string): Promise<T | null> {
  const response = await fetch(url);
  if (response.status === 404) return null;
  const payload = (await response.json().catch(() => null)) as PlainObject | null;
  if (!response.ok) {
    const error = asObject(payload?.error);
    throw new Error(text(error.message, response.statusText));
  }
  return payload as T;
}

function buildTimelineCards(segments: TimelineSegment[], assets: AssetRecord[]) {
  return segments.map((segment, index) => {
    const asset = assets.find((item) => item.id === segment.assetId) ?? null;
    return {
      id: `${segment.index}-${segment.label}`,
      title: mapSegmentTitle(segment.label),
      purpose: mapSegmentPurpose(segment.label),
      duration: secondsLabel(segment.durationMs),
      range: `${msToClock(segment.startMs)} - ${msToClock(segment.startMs + segment.durationMs)}`,
      previewUrl: asset?.previewUrl ?? null,
      segment,
      color: SEGMENT_COLOR_MAP[index % SEGMENT_COLOR_MAP.length],
    } satisfies TimelineCard;
  });
}

function buildRuleList(segment: TimelineSegment | null) {
  if (!segment) return [] as string[];
  const rules: string[] = [];

  if (typeof segment.sourceStartMs === "number" && typeof segment.sourceDurationMs === "number") {
    rules.push(`\u7d20\u6750\u622a\u53d6\uff1a${msToClock(segment.sourceStartMs)} - ${msToClock(segment.sourceStartMs + segment.sourceDurationMs)}`);
  }

  switch (segment.gapHandling?.status) {
    case "direct":
      rules.push("\u5f53\u524d\u6bb5\u76f4\u63a5\u590d\u7528\u5df2\u5339\u914d\u7d20\u6750\uff0c\u4e0d\u989d\u5916\u8865\u955c\u5934\u3002");
      break;
    case "adapted":
      rules.push("\u5f53\u524d\u6bb5\u505a\u8f7b\u91cf\u7ed3\u6784\u8c03\u6574\uff0c\u7528\u5b57\u5e55\u548c\u8282\u594f\u8865\u9f50\u8868\u8fbe\u3002");
      break;
    case "supplemented":
      rules.push("\u5f53\u524d\u6bb5\u5b58\u5728\u7d20\u6750\u7f3a\u53e3\uff0c\u901a\u8fc7\u6587\u6848\u6216\u5305\u88c5\u8865\u5168\u7ed3\u679c\u8868\u8fbe\u3002");
      break;
    case "unresolved":
      rules.push("\u5f53\u524d\u6bb5\u7d20\u6750\u652f\u6301\u8f83\u5f31\uff0c\u4f18\u5148\u4fdd\u7559\u7ed3\u6784\u4f5c\u7528\u5e76\u538b\u7f29\u590d\u6742\u8868\u8fbe\u3002");
      break;
  }

  switch (segment.gapHandling?.method) {
    case "reuse_existing_asset":
      rules.push("\u4ee5\u73b0\u6709\u7d20\u6750\u590d\u7528\u4e3a\u4e3b\uff0c\u4f18\u5148\u4fdd\u8bc1\u7ed3\u6784\u627f\u63a5\u3002");
      break;
    case "structure_downgrade":
      rules.push("\u9002\u5f53\u964d\u4f4e\u955c\u5934\u590d\u6742\u5ea6\uff0c\u4fdd\u7559\u7ed3\u6784\u76ee\u7684\uff0c\u4e0d\u5f3a\u6c42\u5b8c\u5168\u590d\u523b\u3002");
      break;
    case "subtitle_voiceover_fill":
      rules.push("\u7528\u5b57\u5e55\u6216\u53e3\u64ad\u8865\u8db3\u4fe1\u606f\u5bc6\u5ea6\uff0c\u907f\u514d\u7d20\u6750\u4e0d\u8db3\u5bfc\u81f4\u65ad\u5c42\u3002");
      break;
    case "packaging_fill":
      rules.push("\u7528\u5305\u88c5\u5c42\u5f3a\u5316\u91cd\u70b9\u5448\u73b0\uff0c\u8ba9\u6838\u5fc3\u4fe1\u606f\u4ecd\u7136\u88ab\u89c2\u4f17\u611f\u77e5\u3002");
      break;
    case "aigc_or_reshoot_needed":
      rules.push("\u8fd9\u4e00\u6bb5\u66f4\u9002\u5408\u8865\u62cd\u6216\u540e\u7eed\u7528 AIGC \u65b9\u5f0f\u8865\u955c\u5934\u3002");
      break;
  }

  return rules;
}

function buildRenderNotes() {
  return [
    "\u5b57\u5e55\u6837\u5f0f\uff1a\u5ef6\u7eed\u53c2\u8003\u89c6\u9891\u7684\u53cc\u884c\u5927\u5b57\u5e55\u548c\u91cd\u70b9\u8bcd\u5f3a\u5316\u65b9\u5f0f\u3002",
    "\u8f6c\u573a\u8282\u594f\uff1a\u4ee5\u5e72\u51c0\u76f4\u63a5\u7684\u5207\u6362\u4e3a\u4e3b\uff0c\u4fdd\u7559\u53c2\u8003\u89c6\u9891\u7684\u63a8\u8fdb\u901f\u5ea6\u3002",
    "\u60c5\u7eea\u63a8\u8fdb\uff1a\u4ece\u5f00\u573a\u5438\u5f15\u9010\u6b65\u63a8\u5411\u5356\u70b9\u548c\u8f6c\u5316\u6536\u53e3\u3002",
    "CTA \u6536\u53e3\uff1a\u7ed3\u5c3e\u505a\u5f3a\u5316\u884c\u52a8\u63d0\u793a\uff0c\u907f\u514d\u5728\u4e2d\u6bb5\u8fc7\u65e9\u6253\u65ad\u3002",
  ];
}

export function TimelinePage() {
  const searchParams = useSearchParams();
  const [currentProjectId, setCurrentProjectId] = useState("");
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [referenceVideos, setReferenceVideos] = useState<ReferenceVideoRecord[]>([]);
  const [currentReferenceId, setCurrentReferenceId] = useState("");
  const [template, setTemplate] = useState<TemplateRecord | null>(null);
  const [generations, setGenerations] = useState<GenerationVersionRecord[]>([]);
  const [currentGenerationId, setCurrentGenerationId] = useState("");
  const [timelinePlan, setTimelinePlan] = useState<TimelinePlanRecord | null>(null);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [renderedVideo, setRenderedVideo] = useState<RenderedVideoRecord | null>(null);
  const [selectedSegmentIndex, setSelectedSegmentIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<"render" | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const currentReference = useMemo(
    () => referenceVideos.find((item) => item.id === currentReferenceId) ?? null,
    [currentReferenceId, referenceVideos],
  );
  const currentGeneration = useMemo(
    () => generations.find((item) => item.id === currentGenerationId) ?? null,
    [currentGenerationId, generations],
  );
  const timelineCards = useMemo(
    () => buildTimelineCards(asArray<TimelineSegment>(timelinePlan?.timelineSegments), assets),
    [assets, timelinePlan?.timelineSegments],
  );
  const selectedCard = timelineCards[selectedSegmentIndex] ?? timelineCards[0] ?? null;
  const selectedAsset = useMemo(
    () => assets.find((item) => item.id === selectedCard?.segment.assetId) ?? null,
    [assets, selectedCard?.segment.assetId],
  );
  const segmentRules = useMemo(() => buildRuleList(selectedCard?.segment ?? null), [selectedCard?.segment]);

  async function persistContext(projectId: string, referenceVideoId: string, generationVersionId?: string) {
    try {
      await requestJson("/api/dashboard/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: projectId || null,
          referenceVideoId: referenceVideoId || null,
          generationVersionId: generationVersionId || null,
        }),
      });
    } catch {}
  }

  async function loadRenderedVideo(projectId: string, referenceVideoId: string, generationVersionId: string) {
    if (!projectId || !referenceVideoId || !generationVersionId) {
      setRenderedVideo(null);
      return;
    }
    const payload = await requestOptional<{ data?: { renderedVideo?: RenderedVideoRecord } }>(
      `/api/projects/${projectId}/reference-videos/${referenceVideoId}/render-video?generationVersionId=${encodeURIComponent(generationVersionId)}`,
    );
    setRenderedVideo(
      payload?.data?.renderedVideo ?? { status: "missing", videoUrl: null, updatedAt: null, task: null },
    );
  }

  async function ensureTimelineForVersion(projectId: string, referenceVideoId: string, generationVersionId: string) {
    const payload = await requestOptional<{ data?: { timelinePlan?: TimelinePlanRecord } }>(
      `/api/projects/${projectId}/reference-videos/${referenceVideoId}/timeline?generationVersionId=${encodeURIComponent(generationVersionId)}`,
    );
    if (payload?.data?.timelinePlan) return payload.data.timelinePlan;
    await requestJson(`/api/projects/${projectId}/reference-videos/${referenceVideoId}/timeline`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ generationVersionId }),
    });
    return null;
  }

  async function loadWorkspace() {
    setLoading(true);
    setFeedback(null);
    try {
      const [projectsPayload, contextPayload] = await Promise.all([
        requestJson<{ data?: { projects?: ProjectRecord[] } }>("/api/projects"),
        requestOptional<{ data?: { context?: DashboardContext } }>("/api/dashboard/context"),
      ]);
      const projects = projectsPayload.data?.projects ?? [];
      const context = contextPayload?.data?.context ?? {};
      const urlProjectId = searchParams.get("projectId");
      const urlReferenceId = searchParams.get("referenceVideoId");
      const urlGenerationId = searchParams.get("generationVersionId");

      const nextProjectId =
        (urlProjectId && projects.some((item) => item.id === urlProjectId) && urlProjectId) ||
        (context.projectId && projects.some((item) => item.id === context.projectId) && context.projectId) ||
        projects[0]?.id ||
        "";

      if (!nextProjectId) {
        setCurrentProjectId("");
        setProject(null);
        setReferenceVideos([]);
        setCurrentReferenceId("");
        setTemplate(null);
        setGenerations([]);
        setCurrentGenerationId("");
        setTimelinePlan(null);
        setAssets([]);
        setRenderedVideo(null);
        return;
      }

      const [projectPayload, videosPayload, assetsPayload] = await Promise.all([
        requestJson<{ data?: { project?: ProjectRecord } }>(`/api/projects/${nextProjectId}`),
        requestJson<{ data?: { referenceVideos?: ReferenceVideoRecord[] } }>(`/api/projects/${nextProjectId}/reference-videos`),
        requestJson<{ data?: { userAssets?: Array<{ id: string; fileName: string; assetType?: string }> } }>(
          `/api/projects/${nextProjectId}/assets`,
        ),
      ]);

      const videos = videosPayload.data?.referenceVideos ?? [];
      const nextReferenceId =
        (urlReferenceId && videos.some((item) => item.id === urlReferenceId) && urlReferenceId) ||
        (context.referenceVideoId && videos.some((item) => item.id === context.referenceVideoId) && context.referenceVideoId) ||
        videos[0]?.id ||
        "";

      const previewAssets = (assetsPayload.data?.userAssets ?? []).map((item) => ({
        ...item,
        previewUrl:
          item.assetType === "image" || item.assetType === "video"
            ? `/api/projects/${nextProjectId}/assets/${item.id}/preview`
            : null,
      }));

      setCurrentProjectId(nextProjectId);
      setProject(projectPayload.data?.project ?? null);
      setReferenceVideos(videos);
      setCurrentReferenceId(nextReferenceId);
      setAssets(previewAssets);

      if (!nextReferenceId) {
        setTemplate(null);
        setGenerations([]);
        setCurrentGenerationId("");
        setTimelinePlan(null);
        setRenderedVideo(null);
        await persistContext(nextProjectId, "");
        return;
      }

      const [templatePayload, generationsPayload] = await Promise.all([
        requestOptional<{ data?: { template?: TemplateRecord } }>(
          `/api/projects/${nextProjectId}/reference-videos/${nextReferenceId}/template`,
        ),
        requestJson<{ data?: { generationVersions?: GenerationVersionRecord[] } }>(
          `/api/projects/${nextProjectId}/reference-videos/${nextReferenceId}/generations`,
        ),
      ]);

      const nextGenerations = generationsPayload.data?.generationVersions ?? [];
      const nextGenerationId =
        (urlGenerationId && nextGenerations.some((item) => item.id === urlGenerationId) && urlGenerationId) ||
        (context.generationVersionId &&
          nextGenerations.some((item) => item.id === context.generationVersionId) &&
          context.generationVersionId) ||
        nextGenerations[0]?.id ||
        "";

      setTemplate(templatePayload?.data?.template ?? null);
      setGenerations(nextGenerations);
      setCurrentGenerationId(nextGenerationId);

      const nextTimelinePlan = nextGenerationId
        ? await ensureTimelineForVersion(nextProjectId, nextReferenceId, nextGenerationId)
        : null;

      setTimelinePlan(nextTimelinePlan);
      setSelectedSegmentIndex(0);
      await loadRenderedVideo(nextProjectId, nextReferenceId, nextGenerationId);
      await persistContext(nextProjectId, nextReferenceId, nextGenerationId);

      if (!nextTimelinePlan && nextGenerationId) {
        setFeedback({ tone: "success", message: COPY.ensureTimeline });
      }
    } catch (error) {
      setFeedback({ tone: "error", message: error instanceof Error ? error.message : COPY.loadFailed });
    } finally {
      setLoading(false);
    }
  }

  async function generateVideo() {
    if (!currentProjectId || !currentReferenceId || !currentGenerationId) {
      setFeedback({ tone: "error", message: COPY.noVersionContext });
      return;
    }
    if (!timelinePlan || timelinePlan.status !== "ready") {
      setFeedback({ tone: "error", message: COPY.timelineNotReady });
      return;
    }
    setSubmitting("render");
    setFeedback(null);
    try {
      await requestJson(`/api/projects/${currentProjectId}/reference-videos/${currentReferenceId}/render-video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ generationVersionId: currentGenerationId }),
      });
      setFeedback({
        tone: "success",
        message: COPY.renderQueued.replace("{version}", versionTitle(currentGeneration)),
      });
      await loadRenderedVideo(currentProjectId, currentReferenceId, currentGenerationId);
    } catch (error) {
      setFeedback({ tone: "error", message: error instanceof Error ? error.message : COPY.renderFailed });
    } finally {
      setSubmitting(null);
    }
  }

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.toString()]);

  useEffect(() => {
    if (!currentProjectId || !currentReferenceId || !currentGenerationId) return undefined;
    const timelineBusy = !timelinePlan || timelinePlan.status === "processing" || timelinePlan.status === "pending";
    const renderBusy = renderedVideo?.status === "processing";
    if (!timelineBusy && !renderBusy) return undefined;
    const timer = window.setInterval(() => {
      void loadWorkspace();
    }, 4000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProjectId, currentReferenceId, currentGenerationId, timelinePlan?.status, renderedVideo?.status]);

  const renderNotes = buildRenderNotes();

  return (
    <AppShell sidebar={<Sidebar />} header={<PageHeader minimal />}>
      <PageContainer breadcrumbs={[COPY.breadcrumbsRoot, COPY.breadcrumbsProject, versionTitle(currentGeneration)]}>
        <div className="ac-timeline-page">
          {feedback ? (
            <div className={`ac-timeline-page__feedback ac-timeline-page__feedback--${feedback.tone}`}>
              {feedback.message}
            </div>
          ) : null}

          <div className="ac-timeline-page__hero">
            <div>
              <Typography.Title level="h1" className="ac-timeline-page__hero-title">
                {COPY.pageTitle}
              </Typography.Title>
              <Typography.Paragraph className="ac-timeline-page__hero-subtitle">
                {COPY.pageSubtitle}
              </Typography.Paragraph>
              <div className="ac-timeline-page__hero-meta">
                <span className="ac-timeline-page__project">{text(project?.name, COPY.noProject)}</span>
                <span className="ac-timeline-page__pill">{versionTitle(currentGeneration)}</span>
                <span>{COPY.referenceVideo}：{text(currentReference?.fileName, COPY.noUpload)}</span>
                <span>{COPY.template}：{text(template?.name, COPY.noTemplate)}</span>
                <span>{COPY.timelineUpdated}：{formatDateTime(timelinePlan?.updatedAt)}</span>
              </div>
            </div>

            <div className="ac-timeline-page__hero-actions">
              <Button
                theme="primary"
                size="large"
                icon={<VideoIcon />}
                loading={submitting === "render"}
                disabled={!timelinePlan || timelinePlan.status !== "ready"}
                onClick={() => void generateVideo()}
              >
                {renderedVideo?.status === "ready" ? COPY.rebuildVideo : COPY.buildVideo}
              </Button>
            </div>
          </div>

          <SectionCard title={COPY.finalVideo} className="ac-timeline-card">
            {loading ? (
              <Skeleton rowCol={[{ width: "100%", height: "320px" }]} animation="gradient" />
            ) : renderedVideo?.status === "ready" && renderedVideo.videoUrl ? (
              <div className="ac-timeline-render-card">
                <div className="ac-timeline-render-card__video-wrap">
                  <video key={renderedVideo.videoUrl} className="ac-timeline-render-card__video" src={renderedVideo.videoUrl} controls preload="metadata" />
                </div>
                <div className="ac-timeline-render-card__meta">
                  <div>
                    <strong>{COPY.renderReadyTitle}</strong>
                    <p>{COPY.renderReadyBody}</p>
                  </div>
                  <Tag theme="success" variant="light">
                    {COPY.updateTime}：{formatDateTime(renderedVideo.updatedAt)}
                  </Tag>
                </div>
              </div>
            ) : (
              <div className="ac-timeline-empty">
                <h3>
                  {renderedVideo?.status === "processing"
                    ? COPY.renderProcessingTitle
                    : renderedVideo?.status === "failed"
                      ? COPY.renderFailedTitle
                      : COPY.renderMissingTitle}
                </h3>
                <p>
                  {renderedVideo?.status === "processing"
                    ? text(renderedVideo.task?.message, COPY.renderProcessingBody)
                    : renderedVideo?.status === "failed"
                      ? text(renderedVideo.task?.message, COPY.renderFailedBody)
                      : COPY.renderMissingBody}
                </p>
              </div>
            )}
          </SectionCard>

          <div className="ac-timeline-layout">
            <SectionCard title={COPY.segmentList} className="ac-timeline-side-card">
              {loading ? (
                <Skeleton rowCol={[{ width: "100%", height: "420px" }]} animation="gradient" />
              ) : timelineCards.length ? (
                <div className="ac-timeline-list">
                  {timelineCards.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      className={selectedCard?.id === item.id ? "ac-timeline-list__item ac-timeline-list__item--active" : "ac-timeline-list__item"}
                      onClick={() => setSelectedSegmentIndex(index)}
                    >
                      <span className={`ac-timeline-list__index ac-timeline-list__index--${item.color}`}>{item.segment.index}</span>
                      <div className="ac-timeline-list__meta">
                        <strong>{item.title}</strong>
                        <span>{item.range}</span>
                      </div>
                      <em>{item.duration}</em>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="ac-timeline-empty ac-timeline-empty--compact">
                  <h3>{COPY.noTimelineTitle}</h3>
                  <p>{COPY.noTimelineBody}</p>
                </div>
              )}
            </SectionCard>

            <div className="ac-timeline-main-card">
              <SectionCard
                className="ac-timeline-detail-card"
                title={selectedCard ? `${selectedCard.title} · ${COPY.detailTitle}` : COPY.detailTitle}
                actions={selectedCard ? <span>{selectedCard.range}</span> : undefined}
              >
                {loading ? (
                  <Skeleton rowCol={[{ width: "100%", height: "460px" }]} animation="gradient" />
                ) : selectedCard ? (
                  <div className="ac-timeline-detail">
                    <div className="ac-timeline-detail__grid ac-timeline-detail__grid--wide">
                      <div className="ac-timeline-asset-panel">
                        <Typography.Title level="h4">{COPY.assetPanel}</Typography.Title>
                        {selectedAsset?.previewUrl ? (
                          <div className="ac-timeline-asset-panel__preview" style={{ backgroundImage: `url("${selectedAsset.previewUrl}")` }}>
                            <div className="ac-timeline-asset-panel__play">
                              <PlayCircleIcon size="26px" />
                              <span>
                                {typeof selectedCard.segment.sourceStartMs === "number"
                                  ? `${msToClock(selectedCard.segment.sourceStartMs)} / ${secondsLabel(selectedCard.segment.sourceDurationMs ?? selectedCard.segment.durationMs)}`
                                  : `00:00 / ${secondsLabel(selectedCard.segment.durationMs)}`}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="ac-timeline-asset-panel__preview ac-timeline-asset-panel__preview--empty">
                            {COPY.noAssetPreview}
                          </div>
                        )}
                        <div className="ac-timeline-asset-panel__meta">
                          <strong>{text(selectedAsset?.fileName, COPY.unmappedAsset)}</strong>
                          <Tag theme="success" variant="light">
                            {selectedAsset?.assetType === "image" ? COPY.imageAsset : COPY.videoAsset}
                          </Tag>
                        </div>
                        <div className="ac-timeline-asset-panel__foot">
                          <span>{COPY.assetId}：{text(selectedCard.segment.assetId, COPY.unmappedAsset)}</span>
                          <span>{COPY.clipDuration}：{selectedCard.duration}</span>
                        </div>
                      </div>

                      <div className="ac-timeline-content-panel">
                        <Typography.Title level="h4">{COPY.contentPanel}</Typography.Title>
                        <div className="ac-timeline-content-panel__box">
                          <p>{text(selectedCard.segment.scriptDraft, COPY.noScript)}</p>
                        </div>
                        {asArray<string>(selectedCard.segment.subtitleLines).length ? (
                          <div className="ac-timeline-rules-panel__list ac-timeline-rules-panel__list--notes">
                            {asArray<string>(selectedCard.segment.subtitleLines).map((item, index) => (
                              <div key={`subtitle-${index}`} className="ac-timeline-rules-panel__item">
                                <CheckCircleFilledIcon size="16px" />
                                <span>{`${COPY.subtitlePrefix} ${index + 1}：${item}`}</span>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="ac-timeline-detail__bottom ac-timeline-detail__bottom--wide">
                      <div className="ac-timeline-info-panel">
                        <Typography.Title level="h4">{COPY.purposePanel}</Typography.Title>
                        <p>{selectedCard.purpose}</p>
                        <div className="ac-timeline-highlight">
                          <span>{COPY.tagLabel}</span>
                          <strong>{selectedCard.title}</strong>
                        </div>
                      </div>

                      <div className="ac-timeline-rules-panel">
                        <Typography.Title level="h4">{COPY.rulesPanel}</Typography.Title>
                        {segmentRules.length ? (
                          <div className="ac-timeline-rules-panel__list">
                            {segmentRules.map((item, index) => (
                              <div key={`${selectedCard.id}-${index}`} className="ac-timeline-rules-panel__item">
                                <CheckCircleFilledIcon size="16px" />
                                <span>{item}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="ac-timeline-empty ac-timeline-empty--compact">
                            <h3>{COPY.noRulesTitle}</h3>
                            <p>{COPY.noRulesBody}</p>
                          </div>
                        )}
                      </div>

                      <div className="ac-timeline-content-panel">
                        <Typography.Title level="h4">{COPY.stylePanel}</Typography.Title>
                        <div className="ac-timeline-rules-panel__list">
                          {renderNotes.map((item, index) => (
                            <div key={`render-note-${index}`} className="ac-timeline-rules-panel__item">
                              <CheckCircleFilledIcon size="16px" />
                              <span>{item}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="ac-timeline-empty ac-timeline-empty--compact">
                    <h3>{COPY.noDetailTitle}</h3>
                    <p>{COPY.noDetailBody}</p>
                  </div>
                )}
              </SectionCard>
            </div>
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
