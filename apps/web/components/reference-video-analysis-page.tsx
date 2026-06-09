"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Skeleton,
  Space,
  Tabs,
  Typography,
} from "tdesign-react";
import {
  CheckCircleFilledIcon,
  FileIcon,
  ImageIcon,
  PlayCircleIcon,
  TimeIcon,
  UploadIcon,
} from "tdesign-icons-react";
import { AppShell } from "@/components/ui/app-shell";
import { MetricCard } from "@/components/ui/metric-card";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { SectionCard } from "@/components/ui/section-card";
import { Sidebar } from "@/components/ui/sidebar";
import { StatusTag } from "@/components/ui/status-tag";

type PlainObject = Record<string, unknown>;

type ReferenceVideoAnalysisPageProps = {
  defaultProjectId?: string;
  defaultReferenceVideoId?: string;
};

type DashboardContext = {
  projectId: string | null;
  referenceVideoId: string | null;
  generationVersionId: string | null;
};

type ProjectRecord = {
  id: string;
  name: string;
  status?: string;
};

type ReferenceVideoRecord = {
  id: string;
  fileName: string;
  status?: string;
  preprocessStatus?: string;
  fileSize?: string | number;
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  createdAt?: string;
  updatedAt?: string;
};

type TaskRecord = {
  id: string;
  type?: string;
  status?: string;
  stage?: string | null;
  message?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

type AnalysisRecord = {
  id?: string;
  status?: string;
  summary?: string;
  hook?: PlainObject | null;
  segments?: PlainObject[];
  rhythm?: PlainObject | null;
  sellingPointFlow?: PlainObject | null;
  cta?: PlainObject | null;
  packagingStyle?: PlainObject | null;
  directorNotes?: PlainObject | null;
  updatedAt?: string;
};

type TranscriptArtifact = {
  fullTranscript?: string;
  segments?: Array<{
    index?: number;
    text?: string;
  }>;
  language?: string;
};

type VisualSummaryArtifact = {
  frameSummaries?: Array<{
    frameIndex?: number;
    timestampMs?: number;
    summary?: string;
    visualType?: string;
    detectedTexts?: string[];
    packagingHints?: string[];
  }>;
  visualPatternSummary?: {
    overallStyle?: string;
    subtitleDensity?: string;
    emotionTone?: string;
    transitionStyle?: string;
  };
  sceneHints?: Array<{
    startMs?: number;
    endMs?: number;
    hint?: string;
  }>;
};

type AnalysisArtifacts = {
  transcript?: TranscriptArtifact | null;
  visualSummary?: VisualSummaryArtifact | null;
  analysisResult?: PlainObject | null;
};

type AnalysisSegment = {
  index: number;
  title: string;
  summary: string;
  purpose: string;
  startMs?: number | null;
  endMs?: number | null;
};

type InsightCard = {
  key: string;
  title: string;
  content: string;
  detail: string;
  tone: "blue" | "green" | "orange" | "yellow";
};

type StatusItem = {
  id: string;
  label: string;
  time: string;
  state: "done" | "processing" | "pending" | "failed";
};

type FeedbackState = {
  tone: "success" | "error";
  message: string;
} | null;

const TAB_OPTIONS = [
  { value: "overview", label: "分析概览" },
  { value: "transcript", label: "转录文本" },
  { value: "visual-summary", label: "视频摘要" },
  { value: "analysis-result", label: "分析结果" },
] as const;

function asObject(value: unknown): PlainObject {
  return value && typeof value === "object" ? (value as PlainObject) : {};
}

function asArray<T = unknown>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function text(value: unknown, fallback = "-") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function formatDateTime(value: unknown, fallback = "-") {
  if (typeof value !== "string" || !value.trim()) {
    return fallback;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return fallback;
  }

  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

function formatDuration(ms?: number | null, fallback = "-") {
  if (typeof ms !== "number" || ms <= 0) {
    return fallback;
  }

  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatRange(startMs?: number | null, endMs?: number | null, fallback = "-") {
  if (typeof startMs !== "number" || typeof endMs !== "number") {
    return fallback;
  }

  return `${formatDuration(startMs)} - ${formatDuration(endMs)}`;
}

function fileSizeText(value: unknown, fallback = "-") {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return fallback;
  }

  if (numeric >= 1024 * 1024 * 1024) {
    return `${(numeric / 1024 / 1024 / 1024).toFixed(1)} GB`;
  }
  if (numeric >= 1024 * 1024) {
    return `${(numeric / 1024 / 1024).toFixed(1)} MB`;
  }
  if (numeric >= 1024) {
    return `${(numeric / 1024).toFixed(1)} KB`;
  }
  return `${numeric} B`;
}

function countTranscriptCharacters(transcript: TranscriptArtifact | null) {
  const fullText = typeof transcript?.fullTranscript === "string" ? transcript.fullTranscript : "";
  return fullText.replace(/\s+/g, "").length;
}

function countAnalysisModules(analysis: AnalysisRecord | null) {
  if (!analysis) {
    return 0;
  }

  return [
    analysis.hook,
    analysis.segments && analysis.segments.length > 0,
    analysis.rhythm,
    analysis.sellingPointFlow,
    analysis.cta,
    analysis.packagingStyle,
    analysis.directorNotes,
  ].filter(Boolean).length;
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
  if (response.status === 404) {
    return null;
  }

  const payload = (await response.json().catch(() => null)) as PlainObject | null;
  if (!response.ok) {
    const error = asObject(payload?.error);
    throw new Error(text(error.message, response.statusText));
  }

  return payload as T;
}

function getAnalysisSegments(analysis: AnalysisRecord | null) {
  return asArray(analysis?.segments)
    .map((segment, index) => {
      const item = asObject(segment);
      return {
        index: typeof item.index === "number" ? item.index : index + 1,
        title: text(item.title, `片段 ${index + 1}`),
        summary: text(item.summary, "暂无摘要"),
        purpose: text(item.purpose, "暂无结构说明"),
        startMs: typeof item.startMs === "number" ? item.startMs : null,
        endMs: typeof item.endMs === "number" ? item.endMs : null,
      } satisfies AnalysisSegment;
    })
    .filter((segment) => segment.title !== "-" || segment.summary !== "-" || segment.purpose !== "-");
}

function buildInsightCards(analysis: AnalysisRecord | null): InsightCard[] {
  if (!analysis) {
    return [];
  }

  const hook = asObject(analysis.hook);
  const packagingStyle = asObject(analysis.packagingStyle);
  const sellingPointFlow = asObject(analysis.sellingPointFlow);
  const directorNotes = asObject(analysis.directorNotes);

  return [
    {
      key: "theme",
      title: "核心主题",
      content: text(hook.summary, "暂无主题"),
      detail: text(analysis.summary, "暂无摘要"),
      tone: "blue",
    },
    {
      key: "audience",
      title: "情绪风格",
      content: text(packagingStyle.emotionTone, "暂无风格"),
      detail: text(packagingStyle.summary, "暂无包装风格说明"),
      tone: "green",
    },
    {
      key: "selling-point",
      title: "卖点路径",
      content: text(sellingPointFlow.summary, "暂无卖点路径"),
      detail: asArray<string>(sellingPointFlow.steps).slice(0, 4).join(" / ") || "暂无卖点步骤",
      tone: "orange",
    },
    {
      key: "value",
      title: "导演建议",
      content: text(directorNotes.summary, "暂无建议"),
      detail: asArray<string>(directorNotes.recommendations).slice(0, 2).join(" ") || "暂无可迁移建议",
      tone: "yellow",
    },
  ];
}

function buildStatusItems(tasks: TaskRecord[], analysis: AnalysisRecord | null): StatusItem[] {
  const stages: Array<{ id: string; label: string }> = [
    { id: "preprocess", label: "预处理完成" },
    { id: "transcript", label: "音频转录完成" },
    { id: "visual_understanding", label: "视觉理解完成" },
    { id: "final_analysis", label: "结构分析完成" },
  ];

  return stages.map((stage, index) => {
    const matchedTask = tasks.find((task) => task.stage === stage.id);
    const status = matchedTask?.status;
    const state: StatusItem["state"] =
      analysis && stage.id === "final_analysis"
        ? "done"
        : status === "success"
          ? "done"
          : status === "failed"
            ? "failed"
            : status === "processing" || status === "pending"
              ? "processing"
              : "pending";

    return {
      id: `${stage.id}-${index}`,
      label: stage.label,
      time: formatDateTime(
        matchedTask?.updatedAt ?? (state === "done" && stage.id === "final_analysis" ? analysis?.updatedAt : undefined),
      ),
      state,
    };
  });
}

export function ReferenceVideoAnalysisPage({
  defaultProjectId,
  defaultReferenceVideoId,
}: ReferenceVideoAnalysisPageProps) {
  const [activeTab, setActiveTab] =
    useState<(typeof TAB_OPTIONS)[number]["value"]>("overview");
  const [currentProjectId, setCurrentProjectId] = useState(defaultProjectId ?? "");
  const [currentReferenceVideoId, setCurrentReferenceVideoId] = useState(defaultReferenceVideoId ?? "");
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [referenceVideos, setReferenceVideos] = useState<ReferenceVideoRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisRecord | null>(null);
  const [analysisArtifacts, setAnalysisArtifacts] = useState<AnalysisArtifacts | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const referenceFileInputRef = useRef<HTMLInputElement | null>(null);

  const currentReference = useMemo(
    () => referenceVideos.find((item) => item.id === currentReferenceVideoId) ?? referenceVideos[0] ?? null,
    [currentReferenceVideoId, referenceVideos],
  );

  const coverPreviewUrl = useMemo(() => {
    if (!currentProjectId || !currentReference?.id) {
      return "";
    }

    return `/api/projects/${currentProjectId}/reference-videos/${currentReference.id}/preview`;
  }, [currentProjectId, currentReference]);

  const segments = useMemo(() => getAnalysisSegments(analysis), [analysis]);
  const transcriptArtifact = analysisArtifacts?.transcript ?? null;
  const visualSummaryArtifact = analysisArtifacts?.visualSummary ?? null;

  const outputCards = useMemo(() => {
    const transcriptCount = countTranscriptCharacters(transcriptArtifact);
    const visualSummaryCount = asArray(visualSummaryArtifact?.frameSummaries).length;
    const modulesCount = countAnalysisModules(analysis);

    return [
      {
        title: "转录文本",
        value: transcriptCount > 0 ? `${transcriptCount} 字` : "-",
        desc: transcriptCount > 0 ? "来自真实转录产物" : "暂无转录产物",
        tone: "blue" as const,
        hint: transcriptCount > 0 ? "已完成" : "未生成",
        icon: <FileIcon size="28px" />,
        action: "查看文本",
        actionTab: "transcript" as const,
      },
      {
        title: "视频摘要",
        value: visualSummaryCount > 0 ? `${visualSummaryCount} 帧` : "-",
        desc: visualSummaryCount > 0 ? "来自真实关键帧摘要" : "暂无视频摘要",
        tone: "green" as const,
        hint: visualSummaryCount > 0 ? "已完成" : "未生成",
        icon: <ImageIcon size="28px" />,
        action: "查看摘要",
        actionTab: "visual-summary" as const,
      },
      {
        title: "分析结果",
        value: modulesCount > 0 ? `${modulesCount} 个模块` : "-",
        desc: text(analysis?.summary, modulesCount > 0 ? "已生成结构化结果" : "暂无分析结果"),
        tone: "orange" as const,
        hint: modulesCount > 0 ? "已完成" : "未生成",
        icon: <PlayCircleIcon size="28px" />,
        action: "查看结果",
        actionTab: "analysis-result" as const,
      },
    ];
  }, [analysis, transcriptArtifact, visualSummaryArtifact]);

  const insightCards = useMemo(() => buildInsightCards(analysis), [analysis]);
  const statusItems = useMemo(() => buildStatusItems(tasks, analysis), [analysis, tasks]);

  async function loadContext() {
    const payload = await requestOptional<{ data?: { context?: DashboardContext } }>("/api/dashboard/context");
    return payload?.data?.context ?? null;
  }

  async function loadProjects(preferredProjectId?: string) {
    const payload = await requestJson<{ data?: { projects?: ProjectRecord[] } }>("/api/projects");
    const nextProjects = payload.data?.projects ?? [];

    const nextProjectId =
      preferredProjectId && nextProjects.some((item) => item.id === preferredProjectId)
        ? preferredProjectId
        : currentProjectId && nextProjects.some((item) => item.id === currentProjectId)
          ? currentProjectId
          : nextProjects[0]?.id ?? "";

    if (nextProjectId !== currentProjectId) {
      setCurrentProjectId(nextProjectId);
    }

    return nextProjectId;
  }

  async function loadProjectWorkspace(projectId: string, preferredReferenceId?: string) {
    if (!projectId) {
      setProject(null);
      setReferenceVideos([]);
      setTasks([]);
      setCurrentReferenceVideoId("");
      return "";
    }

    const [projectPayload, referencePayload, taskPayload] = await Promise.all([
      requestJson<{ data?: { project?: ProjectRecord } }>(`/api/projects/${projectId}`),
      requestJson<{ data?: { referenceVideos?: ReferenceVideoRecord[] } }>(
        `/api/projects/${projectId}/reference-videos`,
      ),
      requestJson<{ data?: { tasks?: TaskRecord[] } }>(`/api/projects/${projectId}/tasks`),
    ]);

    const nextReferenceVideos = referencePayload.data?.referenceVideos ?? [];
    const nextReferenceId =
      preferredReferenceId && nextReferenceVideos.some((item) => item.id === preferredReferenceId)
        ? preferredReferenceId
        : currentReferenceVideoId && nextReferenceVideos.some((item) => item.id === currentReferenceVideoId)
          ? currentReferenceVideoId
          : nextReferenceVideos[0]?.id ?? "";

    setProject(projectPayload.data?.project ?? null);
    setReferenceVideos(nextReferenceVideos);
    setTasks(taskPayload.data?.tasks ?? []);

    if (nextReferenceId !== currentReferenceVideoId) {
      setCurrentReferenceVideoId(nextReferenceId);
    }

    return nextReferenceId;
  }

  async function loadReferenceAnalysis(projectId: string, referenceVideoId: string) {
    if (!projectId || !referenceVideoId) {
      setAnalysis(null);
      setAnalysisArtifacts(null);
      return;
    }

    const [analysisPayload, artifactsPayload] = await Promise.all([
      requestOptional<{ data?: { analysis?: AnalysisRecord } }>(
        `/api/projects/${projectId}/reference-videos/${referenceVideoId}/analysis`,
      ),
      requestOptional<{ data?: { artifacts?: AnalysisArtifacts } }>(
        `/api/projects/${projectId}/reference-videos/${referenceVideoId}/analysis-artifacts`,
      ),
    ]);

    setAnalysis(analysisPayload?.data?.analysis ?? null);
    setAnalysisArtifacts(artifactsPayload?.data?.artifacts ?? null);
  }

  async function refreshWorkspace(options?: {
    preferredProjectId?: string;
    preferredReferenceId?: string;
  }) {
    setLoading(true);
    try {
      const effectiveProjectId = await loadProjects(options?.preferredProjectId);
      const effectiveReferenceId = await loadProjectWorkspace(
        effectiveProjectId,
        options?.preferredReferenceId ?? currentReferenceVideoId,
      );

      if (effectiveProjectId && effectiveReferenceId) {
        await loadReferenceAnalysis(effectiveProjectId, effectiveReferenceId);
      } else {
        setAnalysis(null);
        setAnalysisArtifacts(null);
      }
    } finally {
      setLoading(false);
    }
  }

  async function triggerReanalysis() {
    if (!currentProjectId || !currentReference?.id) {
      setFeedback({ tone: "error", message: "当前没有可重新分析的参考视频。" });
      return;
    }

    setReanalyzing(true);
    setFeedback(null);
    try {
      await requestJson(`/api/projects/${currentProjectId}/reference-videos/${currentReference.id}/analyze`, {
        method: "POST",
      });
      await refreshWorkspace({
        preferredProjectId: currentProjectId,
        preferredReferenceId: currentReference.id,
      });
      setFeedback({ tone: "success", message: "已提交重新分析任务。" });
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "重新分析失败。",
      });
    } finally {
      setReanalyzing(false);
    }
  }

  function triggerReferenceUpload() {
    referenceFileInputRef.current?.click();
  }

  async function handleReferenceVideoSelected(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) {
      return;
    }

    if (!currentProjectId) {
      setFeedback({ tone: "error", message: "当前没有可上传参考视频的项目。" });
      return;
    }

    setUploading(true);
    setFeedback(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const uploadPayload = await requestJson<{ data?: { referenceVideo?: ReferenceVideoRecord } }>(
        `/api/projects/${currentProjectId}/reference-video`,
        {
          method: "POST",
          body: formData,
        },
      );

      const nextReference = uploadPayload.data?.referenceVideo;
      if (!nextReference?.id) {
        throw new Error("参考视频上传成功，但没有返回视频标识。");
      }

      await requestJson(`/api/projects/${currentProjectId}/reference-videos/${nextReference.id}/preprocess`, {
        method: "POST",
      });

      await refreshWorkspace({
        preferredProjectId: currentProjectId,
        preferredReferenceId: nextReference.id,
      });

      setFeedback({
        tone: "success",
        message: "参考视频已上传，并已开始预处理。",
      });
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "参考视频上传失败。",
      });
    } finally {
      if (referenceFileInputRef.current) {
        referenceFileInputRef.current.value = "";
      }
      setUploading(false);
    }
  }

  useEffect(() => {
    void (async () => {
      const context = await loadContext();
      await refreshWorkspace({
        preferredProjectId: defaultProjectId ?? context?.projectId ?? undefined,
        preferredReferenceId: defaultReferenceVideoId ?? context?.referenceVideoId ?? undefined,
      });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AppShell sidebar={<Sidebar />} header={<PageHeader minimal />}>
      <PageContainer breadcrumbs={["参考分析", "视频分析"]}>
        <div className="ac-analysis-page">
          <input
            ref={referenceFileInputRef}
            type="file"
            accept="video/*"
            className="ac-analysis-page__file-input"
            onChange={(event) => void handleReferenceVideoSelected(event.target.files)}
          />

          {feedback ? (
            <div
              className={
                feedback.tone === "success"
                  ? "ac-analysis-page__feedback ac-analysis-page__feedback--success"
                  : "ac-analysis-page__feedback ac-analysis-page__feedback--error"
              }
            >
              {feedback.message}
            </div>
          ) : null}

          <div className="ac-analysis-page__hero">
            <div className="ac-analysis-page__hero-main">
              <div
                className={
                  coverPreviewUrl
                    ? "ac-analysis-page__cover"
                    : "ac-analysis-page__cover ac-analysis-page__cover--empty"
                }
                style={coverPreviewUrl ? { backgroundImage: `url("${coverPreviewUrl}")` } : undefined}
              >
                <div className="ac-analysis-page__duration">
                  <PlayCircleIcon size="14px" />
                  <span>{formatDuration(currentReference?.durationMs)}</span>
                </div>
              </div>

              <div className="ac-analysis-page__hero-copy">
                <div className="ac-analysis-page__hero-title-row">
                  <Typography.Title level="h1" className="ac-analysis-page__hero-title">
                    {project?.name ?? "未选择项目"} - 参考视频
                  </Typography.Title>
                </div>

                <Typography.Paragraph className="ac-analysis-page__hero-subtitle">
                  {currentReference?.fileName ?? "暂无参考视频"}
                </Typography.Paragraph>

                <div className="ac-analysis-page__hero-meta">
                  <StatusTag value={analysis ? "ready" : currentReference?.status ?? "draft"} />
                  <span>时长 {formatDuration(currentReference?.durationMs)}</span>
                  <span>大小 {fileSizeText(currentReference?.fileSize)}</span>
                  <span>
                    分辨率{" "}
                    {currentReference?.width && currentReference?.height
                      ? `${currentReference.width}×${currentReference.height}`
                      : "-"}
                  </span>
                  <span>上传时间 {formatDateTime(currentReference?.createdAt)}</span>
                </div>
              </div>
            </div>

            <Space size={14}>
              <Button
                variant="outline"
                size="large"
                icon={<UploadIcon />}
                onClick={triggerReferenceUpload}
                loading={uploading}
              >
                {currentReference ? "替换参考视频" : "上传参考视频"}
              </Button>
              <Button
                theme="primary"
                size="large"
                icon={<PlayCircleIcon />}
                onClick={() => void triggerReanalysis()}
                loading={reanalyzing}
                disabled={!currentReference || currentReference.preprocessStatus !== "ready"}
              >
                重新分析
              </Button>
            </Space>
          </div>

          <Tabs
            className="ac-analysis-tabs"
            value={activeTab}
            onChange={(value) => setActiveTab(String(value) as (typeof TAB_OPTIONS)[number]["value"])}
          >
            <Tabs.TabPanel value="overview" label="分析概览">
              <div className="ac-analysis-page__layout">
                <div className="ac-analysis-page__main">
                  <SectionCard title="分析输出概览" className="ac-analysis-card">
                    {loading ? (
                      <Skeleton rowCol={[{ width: "100%", height: "220px" }]} animation="gradient" />
                    ) : (
                      <div className="ac-analysis-output-grid">
                        {outputCards.map((item) => (
                          <div key={item.title} className="ac-analysis-output-card">
                              <MetricCard
                                title={item.title}
                                value={item.value}
                                desc={item.desc}
                                descTooltip={item.desc}
                                hint={item.hint}
                                icon={item.icon}
                                tone={item.tone}
                                className="ac-metric-card--analysis"
                            />
                            <Button variant="outline" block onClick={() => setActiveTab(item.actionTab)}>
                              {item.action}
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </SectionCard>

                  <SectionCard title="视频结构时间轴" className="ac-analysis-card">
                    {segments.length > 0 ? (
                      <div className="ac-analysis-timeline">
                        {segments.map((segment, index) => {
                          const thumbUrl =
                            currentProjectId && currentReference?.id && typeof segment.startMs === "number"
                              ? `/api/projects/${currentProjectId}/reference-videos/${currentReference.id}/preview?atMs=${segment.startMs}`
                              : "";

                          return (
                            <div key={`${segment.index}-${segment.title}`} className="ac-analysis-timeline__item">
                              <div className={`ac-analysis-timeline__badge ac-analysis-timeline__badge--${index % 5}`}>
                                {segment.title}
                              </div>
                              <div className="ac-analysis-timeline__range">
                                {formatRange(segment.startMs, segment.endMs)}
                              </div>
                              {thumbUrl ? (
                                <div
                                  className="ac-analysis-timeline__thumb"
                                  style={{ backgroundImage: `url("${thumbUrl}")` }}
                                />
                              ) : (
                                <div className="ac-analysis-timeline__thumb ac-analysis-timeline__thumb--empty">
                                  暂无预览
                                </div>
                              )}
                              <div className="ac-ui-tooltip" data-tooltip={segment.summary}>
                                <div className="ac-analysis-timeline__headline">{segment.summary}</div>
                              </div>
                              <div className="ac-ui-tooltip" data-tooltip={segment.purpose}>
                                <div className="ac-analysis-timeline__summary">{segment.purpose}</div>
                              </div>
                              <div className={`ac-analysis-timeline__line ac-analysis-timeline__line--${index % 5}`} />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="ac-analysis-empty">当前还没有真实结构时间轴。</div>
                    )}
                  </SectionCard>

                  <SectionCard title="关键洞察" className="ac-analysis-card">
                    {insightCards.length > 0 ? (
                      <div className="ac-analysis-insights">
                        {insightCards.map((item) => (
                          <div key={item.key} className="ac-analysis-insight-card">
                            <div className={`ac-analysis-insight-card__icon ac-analysis-insight-card__icon--${item.tone}`}>
                              {item.tone === "blue" ? (
                                <FileIcon size="18px" />
                              ) : item.tone === "green" ? (
                                <ImageIcon size="18px" />
                              ) : item.tone === "orange" ? (
                                <TimeIcon size="18px" />
                              ) : (
                                <CheckCircleFilledIcon size="18px" />
                              )}
                            </div>
                            <div className="ac-analysis-insight-card__title">{item.title}</div>
                              <div className="ac-ui-tooltip" data-tooltip={item.content}>
                                <div className="ac-analysis-insight-card__content">{item.content}</div>
                              </div>
                              <div className="ac-ui-tooltip" data-tooltip={item.detail}>
                                <div className="ac-analysis-insight-card__detail">{item.detail}</div>
                              </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="ac-analysis-empty">当前还没有真实洞察结果。</div>
                    )}
                  </SectionCard>
                </div>

                <div className="ac-analysis-page__side">
                  <SectionCard title="视频基本信息" className="ac-analysis-side-card">
                    <div className="ac-analysis-info-list">
                      <div className="ac-analysis-info-list__row">
                        <span>文件名称</span>
                        <strong>{currentReference?.fileName ?? "-"}</strong>
                      </div>
                      <div className="ac-analysis-info-list__row">
                        <span>时长</span>
                        <strong>{formatDuration(currentReference?.durationMs)}</strong>
                      </div>
                      <div className="ac-analysis-info-list__row">
                        <span>分辨率</span>
                        <strong>
                          {currentReference?.width && currentReference?.height
                            ? `${currentReference.width} × ${currentReference.height}`
                            : "-"}
                        </strong>
                      </div>
                      <div className="ac-analysis-info-list__row">
                        <span>帧率</span>
                        <strong>
                          {typeof currentReference?.fps === "number"
                            ? `${Math.round(currentReference.fps)} fps`
                            : "-"}
                        </strong>
                      </div>
                      <div className="ac-analysis-info-list__row">
                        <span>大小</span>
                        <strong>{fileSizeText(currentReference?.fileSize)}</strong>
                      </div>
                      <div className="ac-analysis-info-list__row">
                        <span>上传时间</span>
                        <strong>{formatDateTime(currentReference?.createdAt)}</strong>
                      </div>
                    </div>
                  </SectionCard>

                  <SectionCard title="分析状态" className="ac-analysis-side-card">
                    <div className="ac-analysis-status-list">
                      {statusItems.map((item) => (
                        <div key={item.id} className="ac-analysis-status-list__item">
                          <div className="ac-analysis-status-list__left">
                            <span
                              className={
                                item.state === "done"
                                  ? "ac-analysis-status-list__dot ac-analysis-status-list__dot--done"
                                  : item.state === "processing"
                                    ? "ac-analysis-status-list__dot ac-analysis-status-list__dot--processing"
                                    : item.state === "failed"
                                      ? "ac-analysis-status-list__dot ac-analysis-status-list__dot--failed"
                                      : "ac-analysis-status-list__dot ac-analysis-status-list__dot--pending"
                              }
                            />
                            <span>{item.label}</span>
                          </div>
                          <span className="ac-analysis-status-list__time">{item.time}</span>
                        </div>
                      ))}
                    </div>
                  </SectionCard>

                  <SectionCard title="快速操作" className="ac-analysis-side-card">
                    <div className="ac-analysis-action-list">
                      <Button
                        variant="outline"
                        block
                        icon={<PlayCircleIcon />}
                        onClick={() => void triggerReanalysis()}
                        loading={reanalyzing}
                        disabled={!currentReference || currentReference.preprocessStatus !== "ready"}
                      >
                        重新分析
                      </Button>
                    </div>
                  </SectionCard>
                </div>
              </div>
            </Tabs.TabPanel>

            <Tabs.TabPanel value="transcript" label="转录文本">
              <SectionCard className="ac-analysis-card">
                {transcriptArtifact?.fullTranscript ? (
                  <div className="ac-analysis-transcript">
                    <div className="ac-analysis-transcript__meta">
                      <span>语言：{text(transcriptArtifact.language, "-")}</span>
                      <span>字数：{countTranscriptCharacters(transcriptArtifact)} 字</span>
                    </div>
                    <div className="ac-analysis-transcript__full">{transcriptArtifact.fullTranscript}</div>
                    <div className="ac-analysis-transcript__segments">
                      {asArray(transcriptArtifact.segments).map((segment, index) => {
                        const segmentData = asObject(segment);
                        const segmentIndex =
                          typeof segmentData.index === "number" ? segmentData.index : index + 1;
                        const segmentText = text(segmentData.text, "暂无文本");

                        return (
                          <div key={`${index}-${segmentText}`} className="ac-analysis-transcript__segment">
                            <strong>片段 {segmentIndex}</strong>
                            <p>{segmentText}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="ac-analysis-empty">当前还没有真实转录文本。</div>
                )}
              </SectionCard>
            </Tabs.TabPanel>

            <Tabs.TabPanel value="visual-summary" label="视频摘要">
              <SectionCard className="ac-analysis-card">
                {visualSummaryArtifact ? (
                  <div className="ac-analysis-summary">
                    <div className="ac-analysis-summary__grid">
                      {asArray(visualSummaryArtifact.frameSummaries).map((frame, index) => {
                        const frameData = asObject(frame);
                        const atMs = typeof frameData.timestampMs === "number" ? frameData.timestampMs : undefined;
                        const thumbUrl =
                          currentProjectId && currentReference?.id && typeof atMs === "number"
                            ? `/api/projects/${currentProjectId}/reference-videos/${currentReference.id}/preview?atMs=${atMs}`
                            : "";

                        return (
                          <div key={`${index}-${text(frameData.summary, "frame")}`} className="ac-analysis-summary-card">
                            {thumbUrl ? (
                              <div
                                className="ac-analysis-summary-card__thumb"
                                style={{ backgroundImage: `url("${thumbUrl}")` }}
                              />
                            ) : (
                              <div className="ac-analysis-summary-card__thumb ac-analysis-summary-card__thumb--empty">
                                暂无预览
                              </div>
                            )}
                            <div className="ac-analysis-summary-card__time">{formatDuration(atMs)}</div>
                            <div className="ac-analysis-summary-card__title">
                              {text(frameData.visualType, `关键帧 ${index + 1}`)}
                            </div>
                            <div className="ac-analysis-summary-card__body">{text(frameData.summary, "暂无摘要")}</div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="ac-analysis-summary__pattern">
                      <div className="ac-analysis-result-block">
                        <h4>整体风格</h4>
                        <p>{text(asObject(visualSummaryArtifact.visualPatternSummary).overallStyle, "暂无整体风格")}</p>
                      </div>
                      <div className="ac-analysis-result-block">
                        <h4>字幕密度</h4>
                        <p>{text(asObject(visualSummaryArtifact.visualPatternSummary).subtitleDensity, "暂无字幕密度")}</p>
                      </div>
                      <div className="ac-analysis-result-block">
                        <h4>情绪节奏</h4>
                        <p>{text(asObject(visualSummaryArtifact.visualPatternSummary).emotionTone, "暂无情绪节奏")}</p>
                      </div>
                      <div className="ac-analysis-result-block">
                        <h4>转场方式</h4>
                        <p>{text(asObject(visualSummaryArtifact.visualPatternSummary).transitionStyle, "暂无转场方式")}</p>
                      </div>
                    </div>

                    {asArray(visualSummaryArtifact.sceneHints).length > 0 ? (
                      <div className="ac-analysis-summary__scenes">
                        <Typography.Title level="h4">场景提示</Typography.Title>
                        {asArray(visualSummaryArtifact.sceneHints).map((scene, index) => {
                          const sceneData = asObject(scene);
                          return (
                            <div key={`${index}-${text(sceneData.hint, "scene")}`} className="ac-analysis-summary__scene">
                              <strong>
                                {formatRange(
                                  typeof sceneData.startMs === "number" ? sceneData.startMs : null,
                                  typeof sceneData.endMs === "number" ? sceneData.endMs : null,
                                )}
                              </strong>
                              <p>{text(sceneData.hint, "暂无场景提示")}</p>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="ac-analysis-empty">当前还没有真实视频摘要。</div>
                )}
              </SectionCard>
            </Tabs.TabPanel>

            <Tabs.TabPanel value="analysis-result" label="分析结果">
              <SectionCard className="ac-analysis-card">
                {analysis ? (
                  <div className="ac-analysis-result">
                    <div className="ac-analysis-result__grid">
                      <div className="ac-analysis-result-block">
                        <h4>整体摘要</h4>
                        <p>{text(analysis.summary, "暂无整体摘要")}</p>
                      </div>
                      <div className="ac-analysis-result-block">
                        <h4>开头钩子</h4>
                        <p>{text(asObject(analysis.hook).summary, "暂无钩子信息")}</p>
                      </div>
                      <div className="ac-analysis-result-block">
                        <h4>节奏判断</h4>
                        <p>{text(asObject(analysis.rhythm).summary, "暂无节奏判断")}</p>
                      </div>
                      <div className="ac-analysis-result-block">
                        <h4>CTA 设计</h4>
                        <p>{text(asObject(analysis.cta).summary, "暂无 CTA 信息")}</p>
                      </div>
                      <div className="ac-analysis-result-block">
                        <h4>卖点路径</h4>
                        <p>{text(asObject(analysis.sellingPointFlow).summary, "暂无卖点路径")}</p>
                        {asArray<string>(asObject(analysis.sellingPointFlow).steps).length > 0 ? (
                          <ul>
                            {asArray<string>(asObject(analysis.sellingPointFlow).steps).map((step, index) => (
                              <li key={`${index}-${step}`}>{step}</li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                      <div className="ac-analysis-result-block">
                        <h4>包装风格</h4>
                        <p>{text(asObject(analysis.packagingStyle).summary, "暂无包装风格")}</p>
                      </div>
                      <div className="ac-analysis-result-block">
                        <h4>导演建议</h4>
                        <p>{text(asObject(analysis.directorNotes).summary, "暂无导演建议")}</p>
                        {asArray<string>(asObject(analysis.directorNotes).recommendations).length > 0 ? (
                          <ul>
                            {asArray<string>(asObject(analysis.directorNotes).recommendations).map((item, index) => (
                              <li key={`${index}-${item}`}>{item}</li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="ac-analysis-empty">当前还没有真实分析结果。</div>
                )}
              </SectionCard>
            </Tabs.TabPanel>
          </Tabs>
        </div>
      </PageContainer>
    </AppShell>
  );
}
