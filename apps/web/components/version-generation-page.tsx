"use client";

import type { CSSProperties } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Skeleton, Space, Tag, Typography } from "tdesign-react";
import { CheckCircleFilledIcon, RefreshIcon, RootListIcon } from "tdesign-icons-react";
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

type ProjectRecord = {
  id: string;
  name: string;
};

type ReferenceVideoRecord = {
  id: string;
  fileName: string;
  status?: string;
};

type TemplateRecord = {
  id: string;
  name?: string;
  status?: string;
  createdAt?: string;
};

type GapAnalysisRecord = {
  status?: string;
  slotCoverage?: Array<{ coverageStatus?: string }>;
  missingSlots?: string[];
  partialSlots?: string[];
};

type TaskRecord = {
  id: string;
  type?: string;
  status?: string;
  stage?: string | null;
  message?: string | null;
  createdAt?: string;
  updatedAt?: string;
  referenceVideoId?: string | null;
};

type GenerationSegment = {
  index: number;
  templateSegmentLabel?: string;
  objective?: string;
  scriptDraft?: string;
  gapHandling?: {
    status?: string;
    method?: string;
    notes?: string[];
  };
};

type GenerationVersionRecord = {
  id: string;
  versionType?: string;
  status?: string;
  summary?: string;
  generationStrategy?: string;
  segments?: GenerationSegment[];
  ctaPlan?: unknown;
  packagingPlan?: unknown;
  gapResolutionSummary?: string;
  risks?: string[];
  sourceAssetIds?: string[];
  createdAt?: string;
  updatedAt?: string;
};

type VersionCard = {
  id: string;
  title: string;
  subtitle: string;
  summary: string;
  createdAt: string;
  coverage: number;
  statusLabel: string;
  color: "blue" | "purple" | "orange";
  recommended?: boolean;
  version: GenerationVersionRecord;
};

const STRATEGY_META: Record<
  string,
  {
    label: string;
    summary: string;
    color: "blue" | "purple" | "orange";
  }
> = {
  balanced_v1: {
    label: "版本 A",
    summary: "平衡策略",
    color: "blue",
  },
  reuse_first_v1: {
    label: "版本 B",
    summary: "复用优先",
    color: "purple",
  },
  conversion_first_v1: {
    label: "版本 C",
    summary: "转化优先",
    color: "orange",
  },
};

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
  if (Number.isNaN(date.getTime())) {
    const normalized = value.replace("T", " ");
    return normalized.length >= 16 ? normalized.slice(0, 16) : normalized;
  }
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(/\//g, "-");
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

function statusText(status?: string) {
  if (status === "ready") return "已完成";
  if (status === "processing") return "进行中";
  if (status === "failed") return "失败";
  return "待处理";
}

function computeGapCoverage(gapAnalysis: GapAnalysisRecord | null) {
  const coverage = asArray<{ coverageStatus?: string }>(gapAnalysis?.slotCoverage);
  if (!coverage.length) return 0;
  const score = coverage.reduce((sum, item) => {
    if (item.coverageStatus === "covered") return sum + 1;
    if (item.coverageStatus === "partial") return sum + 0.6;
    return sum;
  }, 0);
  return Math.round((score / coverage.length) * 100);
}

function computeCoverage(_version: GenerationVersionRecord, gapAnalysis: GapAnalysisRecord | null) {
  return computeGapCoverage(gapAnalysis);
}

function gapBadge(status?: string, method?: string) {
  if (status === "direct") return "保持";
  if (status === "adapted") return "优化";
  if (status === "supplemented") return "补齐";
  if (method === "structure_downgrade") return "缩短";
  if (method === "subtitle_voiceover_fill") return "补充";
  if (method === "packaging_fill") return "延展";
  return "保持";
}

function gapBadgeTone(status?: string, method?: string) {
  if (status === "direct") return "green";
  if (status === "adapted") return "purple";
  if (status === "supplemented") return "orange";
  if (method === "structure_downgrade") return "purple";
  if (method === "subtitle_voiceover_fill" || method === "packaging_fill") return "orange";
  return "green";
}

export function VersionGenerationPage() {
  const hasAutoTriggeredRef = useRef(false);
  const [currentProjectId, setCurrentProjectId] = useState("");
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [referenceVideos, setReferenceVideos] = useState<ReferenceVideoRecord[]>([]);
  const [currentReferenceId, setCurrentReferenceId] = useState("");
  const [template, setTemplate] = useState<TemplateRecord | null>(null);
  const [gapAnalysis, setGapAnalysis] = useState<GapAnalysisRecord | null>(null);
  const [generations, setGenerations] = useState<GenerationVersionRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [activeVersionId, setActiveVersionId] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<"generate" | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const currentReference = useMemo(
    () => referenceVideos.find((item) => item.id === currentReferenceId) ?? null,
    [currentReferenceId, referenceVideos],
  );

  const coveragePercent = useMemo(() => computeGapCoverage(gapAnalysis), [gapAnalysis]);
  const latestGenerationTask = useMemo(
    () =>
      tasks
        .filter(
          (task) =>
            task.referenceVideoId === currentReferenceId &&
            (task.type === "generate" || task.type === "generate_versions"),
        )
        .sort((a, b) => `${b.updatedAt ?? ""}`.localeCompare(`${a.updatedAt ?? ""}`))[0] ?? null,
    [currentReferenceId, tasks],
  );

  const versionCards = useMemo(() => {
    return generations.map((item, index) => {
      const key = text(item.versionType, "");
      const meta = STRATEGY_META[key] ?? {
        label: `版本 ${String.fromCharCode(65 + index)}`,
        summary: text(item.generationStrategy, "-"),
        color: (["blue", "purple", "orange"][index] ?? "blue") as "blue" | "purple" | "orange",
      };
      return {
        id: item.id,
        title: meta.label,
        subtitle: meta.summary,
        summary: text(item.summary, text(item.gapResolutionSummary, "暂无版本摘要")),
        createdAt: formatDateTime(item.updatedAt ?? item.createdAt),
        coverage: computeCoverage(item, gapAnalysis),
        statusLabel: statusText(item.status),
        color: meta.color,
        recommended: index === 0,
        version: item,
      } satisfies VersionCard;
    });
  }, [gapAnalysis, generations]);

  const structureTableStyle = useMemo(
    () => ({ "--ac-version-column-count": String(versionCards.length || 1) }) as CSSProperties,
    [versionCards.length],
  );

  const activeCard = useMemo(
    () => versionCards.find((card) => card.id === activeVersionId) ?? versionCards[0] ?? null,
    [activeVersionId, versionCards],
  );

  const canGenerate = Boolean(currentProjectId && currentReferenceId && gapAnalysis?.status === "ready" && template);
  const generationState =
    versionCards.length > 0
      ? "ready"
      : latestGenerationTask?.status === "failed"
        ? "failed"
        : latestGenerationTask?.status ?? (canGenerate ? "pending" : undefined);

  const structureRows = useMemo(() => {
    const segmentGroups = versionCards.map((card) => asArray<GenerationSegment>(card.version.segments));
    const maxLength = segmentGroups.reduce((max, items) => Math.max(max, items.length), 0);

    return Array.from({ length: maxLength }).map((_, rowIndex) => {
      const first = segmentGroups[0]?.[rowIndex];
      return {
        index: rowIndex + 1,
        title: text(first?.templateSegmentLabel, `段落 ${rowIndex + 1}`),
        objective: text(first?.objective, "-"),
        variants: versionCards.map((card) => {
          const segment = asArray<GenerationSegment>(card.version.segments)[rowIndex] ?? null;
          return {
            badge: gapBadge(segment?.gapHandling?.status, segment?.gapHandling?.method),
            tone: gapBadgeTone(segment?.gapHandling?.status, segment?.gapHandling?.method),
            objective: text(segment?.objective, "-"),
            scriptDraft: text(segment?.scriptDraft, "-"),
          };
        }),
      };
    });
  }, [versionCards]);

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
    } catch {
      // ignore persistence failures
    }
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
      const nextProjectId =
        (context.projectId && projects.some((item) => item.id === context.projectId) && context.projectId) ||
        projects[0]?.id ||
        "";

      if (!nextProjectId) {
        setCurrentProjectId("");
        setProject(null);
        setReferenceVideos([]);
        setCurrentReferenceId("");
        setTemplate(null);
        setGapAnalysis(null);
        setGenerations([]);
        setActiveVersionId("");
        return;
      }

      const [projectPayload, videosPayload, tasksPayload] = await Promise.all([
        requestJson<{ data?: { project?: ProjectRecord } }>(`/api/projects/${nextProjectId}`),
        requestJson<{ data?: { referenceVideos?: ReferenceVideoRecord[] } }>(
          `/api/projects/${nextProjectId}/reference-videos`,
        ),
        requestJson<{ data?: { tasks?: TaskRecord[] } }>(`/api/projects/${nextProjectId}/tasks`),
      ]);

      const nextVideos = videosPayload.data?.referenceVideos ?? [];
      const nextReferenceId =
        (context.referenceVideoId &&
          nextVideos.some((item) => item.id === context.referenceVideoId) &&
          context.referenceVideoId) ||
        nextVideos[0]?.id ||
        "";

      setCurrentProjectId(nextProjectId);
      setCurrentReferenceId(nextReferenceId);
      setProject(projectPayload.data?.project ?? null);
      setReferenceVideos(nextVideos);
      setTasks(tasksPayload.data?.tasks ?? []);

      if (!nextReferenceId) {
        setTemplate(null);
        setGapAnalysis(null);
        setGenerations([]);
        setActiveVersionId("");
        await persistContext(nextProjectId, "");
        return;
      }

      const [templatePayload, gapPayload, generationsPayload] = await Promise.all([
        requestOptional<{ data?: { structureTemplate?: TemplateRecord } }>(
          `/api/projects/${nextProjectId}/reference-videos/${nextReferenceId}/template`,
        ),
        requestOptional<{ data?: { gapAnalysis?: GapAnalysisRecord } }>(
          `/api/projects/${nextProjectId}/reference-videos/${nextReferenceId}/gap-analysis`,
        ),
        requestJson<{ data?: { generationVersions?: GenerationVersionRecord[] } }>(
          `/api/projects/${nextProjectId}/reference-videos/${nextReferenceId}/generations`,
        ),
      ]);

      const nextVersions = generationsPayload.data?.generationVersions ?? [];
      const nextActiveVersionId =
        (context.generationVersionId &&
          nextVersions.some((item) => item.id === context.generationVersionId) &&
          context.generationVersionId) ||
        nextVersions[0]?.id ||
        "";

      setTemplate(((templatePayload?.data as PlainObject | undefined)?.structureTemplate as TemplateRecord | null) ?? null);
      setGapAnalysis(gapPayload?.data?.gapAnalysis ?? null);
      setGenerations(nextVersions);
      setActiveVersionId(nextActiveVersionId);
      await persistContext(nextProjectId, nextReferenceId, nextActiveVersionId);
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "版本生成数据加载失败",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadWorkspace();
  }, []);

  useEffect(() => {
    if (!currentProjectId || !currentReferenceId || !template || gapAnalysis?.status !== "ready" || loading || submitting) {
      return;
    }

    if (versionCards.length > 0 || latestGenerationTask?.status === "pending" || latestGenerationTask?.status === "processing") {
      hasAutoTriggeredRef.current = false;
      return;
    }

    if (hasAutoTriggeredRef.current) {
      return;
    }

    let cancelled = false;
    hasAutoTriggeredRef.current = true;

    const triggerInitialGeneration = async () => {
      try {
        await requestJson(
          `/api/projects/${currentProjectId}/reference-videos/${currentReferenceId}/generations`,
          { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
        );
        if (!cancelled) {
          await loadWorkspace();
        }
      } catch (error) {
        if (!cancelled) {
          hasAutoTriggeredRef.current = false;
          setFeedback({
            tone: "error",
            message: error instanceof Error ? error.message : "版本生成启动失败",
          });
        }
      }
    };

    void triggerInitialGeneration();

    return () => {
      cancelled = true;
    };
  }, [
    currentProjectId,
    currentReferenceId,
    gapAnalysis?.status,
    latestGenerationTask?.status,
    loading,
    submitting,
    template,
    versionCards.length,
  ]);

  useEffect(() => {
    if (latestGenerationTask?.status !== "pending" && latestGenerationTask?.status !== "processing") {
      return;
    }

    const timer = window.setTimeout(() => {
      void loadWorkspace();
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [latestGenerationTask?.status]);

  async function handleRegenerate() {
    if (!currentProjectId || !currentReferenceId) {
      setFeedback({ tone: "error", message: "当前没有可用的参考视频。" });
      return;
    }

    setSubmitting("generate");
    setFeedback(null);
    try {
      await requestJson(
        `/api/projects/${currentProjectId}/reference-videos/${currentReferenceId}/generations`,
        { method: "POST" },
      );
      setFeedback({ tone: "success", message: "已重新发起版本生成，请稍后刷新查看结果。" });
      await loadWorkspace();
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "重新生成失败",
      });
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <AppShell sidebar={<Sidebar />} header={<PageHeader minimal />}>
      <PageContainer breadcrumbs={["生成中心", "版本生成"]}>
        <div className="ac-version-page">
          {feedback ? (
            <div className={`ac-version-page__feedback ac-version-page__feedback--${feedback.tone}`}>
              {feedback.message}
            </div>
          ) : null}

          <div className="ac-version-page__hero">
            <div>
              <div className="ac-version-page__hero-title-row">
                <Typography.Title level="h1" className="ac-version-page__hero-title">
                  版本生成
                </Typography.Title>
                <Tag
                  theme={
                    generationState === "ready"
                      ? "success"
                      : generationState === "failed"
                        ? "danger"
                        : "warning"
                  }
                  variant="light"
                  className="ac-version-page__status-tag"
                >
                  {generationState === "ready" ? "已完成" : generationState === "failed" ? "失败" : "进行中"}
                </Tag>
              </div>
              <Typography.Paragraph className="ac-version-page__hero-subtitle">
                基于真实缺口分析结果生成多个版本方案，并选择合适版本进入后续时间轴编排。
              </Typography.Paragraph>
              <div className="ac-version-page__hero-meta">
                <span className="ac-version-page__project">{project?.name ?? "-"}</span>
                <span className="ac-version-page__pill">{statusText(currentReference?.status)}</span>
                <span>参考模板：{text(template?.name, "-")}</span>
                <span>素材覆盖率：{coveragePercent}%</span>
              </div>
            </div>

            <Space size={14}>
              <Button
                variant="outline"
                size="large"
                icon={<RefreshIcon />}
                loading={submitting === "generate"}
                disabled={!canGenerate}
                onClick={() => {
                  void handleRegenerate();
                }}
              >
                重新生成
              </Button>
            </Space>
          </div>

          <div className="ac-version-layout">
            <div className="ac-version-main">
              <SectionCard title={`版本方案 (${versionCards.length})`} className="ac-version-card">
                {loading ? (
                  <Skeleton rowCol={[{ width: "100%", height: "280px" }]} animation="gradient" />
                ) : versionCards.length ? (
                  <div className="ac-version-schemes">
                    {versionCards.map((card) => (
                      <div
                        key={card.id}
                        className={activeCard?.id === card.id ? "ac-version-scheme ac-version-scheme--active" : "ac-version-scheme"}
                        onClick={() => {
                          setActiveVersionId(card.id);
                          void persistContext(currentProjectId, currentReferenceId, card.id);
                        }}
                        role="button"
                        tabIndex={0}
                      >
                        <div className="ac-version-scheme__head">
                          <div className="ac-version-scheme__title-row">
                            <div className={`ac-version-scheme__icon ac-version-scheme__icon--${card.color}`}>
                              <RootListIcon size="16px" />
                            </div>
                            <strong>{card.title}</strong>
                            {card.recommended ? <span className="ac-version-scheme__badge">推荐</span> : null}
                          </div>
                          <div className="ac-version-scheme__subtitle">{card.subtitle}</div>
                        </div>
                        <div className="ac-version-scheme__summary">{card.summary}</div>
                        <div className="ac-version-scheme__meta">
                          <div><CheckCircleFilledIcon size="14px" />状态：{card.statusLabel}</div>
                          <div><CheckCircleFilledIcon size="14px" />更新时间：{card.createdAt}</div>
                        </div>
                        <div className="ac-version-scheme__coverage">
                          <strong>{card.coverage}%</strong>
                          <span>素材覆盖率</span>
                          <div className="ac-version-scheme__coverage-bar">
                            <div
                              className={`ac-version-scheme__coverage-fill ac-version-scheme__coverage-fill--${card.color}`}
                              style={{ width: `${card.coverage}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ac-version-empty">当前还没有真实版本生成结果。</div>
                )}
              </SectionCard>

              <SectionCard title="版本结构对比" className="ac-version-card">
                {loading ? (
                  <Skeleton rowCol={[{ width: "100%", height: "420px" }]} animation="gradient" />
                ) : structureRows.length ? (
                  <div className="ac-version-table" style={structureTableStyle}>
                    <div className="ac-version-table__head">
                      <span>结构模块</span>
                      {versionCards.map((card) => (
                        <span key={card.id}>{card.title}</span>
                      ))}
                    </div>
                    {structureRows.map((row) => (
                      <div key={row.index} className="ac-version-table__row">
                        <div className="ac-version-module">
                          <div className={`ac-version-module__index ac-version-module__index--${Math.min(row.index, 5)}`}>{row.index}</div>
                          <div>
                            <strong>{row.title}</strong>
                            <span>{row.objective}</span>
                          </div>
                        </div>
                        {row.variants.map((item, index) => (
                          <div key={`${row.index}-${index}`} className="ac-version-table__variant">
                            <strong>{item.objective}</strong>
                            <span className={`ac-version-badge ac-version-badge--${item.tone}`}>{item.badge}</span>
                            <span>{item.scriptDraft}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ac-version-empty">当前没有真实版本结构数据。</div>
                )}
              </SectionCard>
            </div>
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
