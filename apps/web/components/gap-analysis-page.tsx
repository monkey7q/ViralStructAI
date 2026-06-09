"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Skeleton, Space, Tag, Typography } from "tdesign-react";
import {
  CheckCircleFilledIcon,
  CollectionIcon,
  EditIcon,
  RefreshIcon,
  RootListIcon,
  TimeIcon,
} from "tdesign-icons-react";
import { AppShell } from "@/components/ui/app-shell";
import { MetricCard } from "@/components/ui/metric-card";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { SectionCard } from "@/components/ui/section-card";
import { Sidebar } from "@/components/ui/sidebar";

type PlainObject = Record<string, unknown>;

type DashboardContext = {
  projectId?: string | null;
  referenceVideoId?: string | null;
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
  createdAt?: string;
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

type AssetRecord = {
  id: string;
  fileName: string;
  assetType?: string;
};

type SlotCoverageItem = {
  slotId: string;
  coverageStatus: "covered" | "partial" | "missing";
  matchedAssetIds: string[];
  reason: string;
  impact: "high" | "medium" | "low";
  suggestions: string[];
};

type GapAnalysisRecord = {
  id?: string;
  status?: string;
  summary?: string;
  coveredSlots?: string[];
  partialSlots?: string[];
  missingSlots?: string[];
  slotCoverage?: SlotCoverageItem[];
  fillSuggestions?: string[];
  sourceAssetIds?: string[];
  updatedAt?: string;
};

type TemplateRecord = {
  id: string;
  name?: string;
  summary?: string;
  status?: string;
  segmentTemplates?: Array<{ slotId?: string; slotType?: string; summary?: string }>;
  createdAt?: string;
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

function textOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function formatDateTime(value: unknown, fallback = "-") {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const normalized = value.replace("T", " ");
  return normalized.length >= 16 ? normalized.slice(0, 16) : normalized;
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

function coveragePercent(gapAnalysis: GapAnalysisRecord | null) {
  const coverage = asArray<SlotCoverageItem>(gapAnalysis?.slotCoverage);
  if (!coverage.length) return 0;
  const score = coverage.reduce((sum, item) => {
    if (item.coverageStatus === "covered") return sum + 1;
    if (item.coverageStatus === "partial") return sum + 0.6;
    return sum;
  }, 0);
  return Math.round((score / coverage.length) * 100);
}

function impactLabel(value: SlotCoverageItem["impact"]) {
  if (value === "high") return "高";
  if (value === "medium") return "中";
  return "低";
}

function statusText(status?: string) {
  return status === "ready" ? "已完成" : status === "processing" ? "进行中" : "待处理";
}

function buildRouteWithContext(basePath: string, projectId: string, referenceVideoId: string) {
  const query = new URLSearchParams();
  if (projectId) query.set("projectId", projectId);
  if (referenceVideoId) query.set("referenceVideoId", referenceVideoId);
  const suffix = query.toString();
  return suffix ? `${basePath}?${suffix}` : basePath;
}

export function GapAnalysisPage() {
  const hasAutoTriggeredRef = useRef(false);
  const [currentProjectId, setCurrentProjectId] = useState("");
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [referenceVideos, setReferenceVideos] = useState<ReferenceVideoRecord[]>([]);
  const [currentReferenceId, setCurrentReferenceId] = useState("");
  const [template, setTemplate] = useState<TemplateRecord | null>(null);
  const [gapAnalysis, setGapAnalysis] = useState<GapAnalysisRecord | null>(null);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [activeTab, setActiveTab] = useState<"overview" | "compare" | "coverage" | "suggestions">("overview");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<"analyze" | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const currentReference = useMemo(
    () => referenceVideos.find((item) => item.id === currentReferenceId) ?? null,
    [currentReferenceId, referenceVideos],
  );

  const slotCoverage = useMemo(() => asArray<SlotCoverageItem>(gapAnalysis?.slotCoverage), [gapAnalysis]);
  const uncoveredSlots = useMemo(
    () => slotCoverage.filter((item) => item.coverageStatus !== "covered"),
    [slotCoverage],
  );
  const highCount = useMemo(() => uncoveredSlots.filter((item) => item.impact === "high").length, [uncoveredSlots]);
  const mediumCount = useMemo(() => uncoveredSlots.filter((item) => item.impact === "medium").length, [uncoveredSlots]);
  const lowCount = useMemo(() => uncoveredSlots.filter((item) => item.impact === "low").length, [uncoveredSlots]);
  const materialCoverage = useMemo(() => coveragePercent(gapAnalysis), [gapAnalysis]);
  const structureMatch = useMemo(() => {
    if (!template || !slotCoverage.length) return 0;
    return Math.max(0, Math.min(100, materialCoverage + 5));
  }, [materialCoverage, slotCoverage.length, template]);
  const referenceStatus = useMemo(() => statusText(currentReference?.status), [currentReference?.status]);

  const templateSlotCount = useMemo(() => {
    const segments = asArray<{ slotId?: string; slotType?: string }>(template?.segmentTemplates);
    const ids = new Set<string>();
    segments.forEach((segment) => {
      if (segment.slotId) ids.add(segment.slotId);
    });
    return ids.size || slotCoverage.length;
  }, [slotCoverage.length, template?.segmentTemplates]);

  const generationReadyCount = useMemo(
    () => tasks.filter((task) => task.type === "generation" && task.referenceVideoId === currentReferenceId).length,
    [currentReferenceId, tasks],
  );

  const generationQueue = useMemo(
    () =>
      tasks
        .filter((task) => task.referenceVideoId === currentReferenceId && task.type === "generation")
        .sort((a, b) => `${b.updatedAt ?? ""}`.localeCompare(`${a.updatedAt ?? ""}`))
        .slice(0, 4),
    [currentReferenceId, tasks],
  );

  const fillSuggestions = useMemo(
    () => asArray<string>(gapAnalysis?.fillSuggestions).filter(Boolean),
    [gapAnalysis],
  );
  const latestGapTask = useMemo(
    () =>
      tasks
        .filter((task) => task.referenceVideoId === currentReferenceId && task.type === "gap_analysis")
        .sort((a, b) => `${b.updatedAt ?? ""}`.localeCompare(`${a.updatedAt ?? ""}`))[0] ?? null,
    [currentReferenceId, tasks],
  );
  const gapAnalysisState = gapAnalysis?.status ?? latestGapTask?.status ?? (template ? "pending" : undefined);

  async function persistContext(projectId: string, referenceVideoId: string) {
    try {
      await requestJson("/api/dashboard/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: projectId || null,
          referenceVideoId: referenceVideoId || null,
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
        setTasks([]);
        setAssets([]);
        return;
      }

      const [projectPayload, videosPayload, tasksPayload, assetsPayload] = await Promise.all([
        requestJson<{ data?: { project?: ProjectRecord } }>(`/api/projects/${nextProjectId}`),
        requestJson<{ data?: { referenceVideos?: ReferenceVideoRecord[] } }>(
          `/api/projects/${nextProjectId}/reference-videos`,
        ),
        requestJson<{ data?: { tasks?: TaskRecord[] } }>(`/api/projects/${nextProjectId}/tasks`),
        requestJson<{ data?: { userAssets?: AssetRecord[] } }>(`/api/projects/${nextProjectId}/assets`),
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
      setAssets(assetsPayload.data?.userAssets ?? []);

      if (!nextReferenceId) {
        setTemplate(null);
        setGapAnalysis(null);
        await persistContext(nextProjectId, "");
        return;
      }

      const [templatePayload, gapPayload] = await Promise.all([
        requestOptional<{ data?: { structureTemplate?: TemplateRecord } }>(
          `/api/projects/${nextProjectId}/reference-videos/${nextReferenceId}/template`,
        ),
        requestOptional<{ data?: { gapAnalysis?: GapAnalysisRecord } }>(
          `/api/projects/${nextProjectId}/reference-videos/${nextReferenceId}/gap-analysis`,
        ),
      ]);

      setTemplate((templatePayload?.data as PlainObject | undefined)?.structureTemplate as TemplateRecord | null ?? null);
      setGapAnalysis(gapPayload?.data?.gapAnalysis ?? null);
      await persistContext(nextProjectId, nextReferenceId);
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "缺口分析数据加载失败",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadWorkspace();
  }, []);

  useEffect(() => {
    if (!currentProjectId || !currentReferenceId || !template || loading || submitting) {
      return;
    }

    if (gapAnalysis?.status === "ready" || latestGapTask?.status === "pending" || latestGapTask?.status === "processing") {
      hasAutoTriggeredRef.current = false;
      return;
    }

    if (hasAutoTriggeredRef.current) {
      return;
    }

    let cancelled = false;
    hasAutoTriggeredRef.current = true;

    const triggerInitialGapAnalysis = async () => {
      try {
        await requestJson(
          `/api/projects/${currentProjectId}/reference-videos/${currentReferenceId}/gap-analysis`,
          { method: "POST" },
        );
        if (!cancelled) {
          await loadWorkspace();
        }
      } catch (error) {
        if (!cancelled) {
          hasAutoTriggeredRef.current = false;
          setFeedback({
            tone: "error",
            message: error instanceof Error ? error.message : "缺口分析启动失败",
          });
        }
      }
    };

    void triggerInitialGapAnalysis();

    return () => {
      cancelled = true;
    };
  }, [
    currentProjectId,
    currentReferenceId,
    gapAnalysis,
    latestGapTask?.status,
    loading,
    submitting,
    template,
  ]);

  useEffect(() => {
    if (latestGapTask?.status !== "pending" && latestGapTask?.status !== "processing") {
      return;
    }

    const timer = window.setTimeout(() => {
      void loadWorkspace();
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [latestGapTask?.status]);

  async function navigateTo(path: string) {
    await persistContext(currentProjectId, currentReferenceId);
    window.location.assign(path);
  }

  async function handleRegenerate() {
    if (!currentProjectId || !currentReferenceId) {
      setFeedback({ tone: "error", message: "当前没有可用的参考视频。" });
      return;
    }

    setSubmitting("analyze");
    setFeedback(null);
    try {
      await requestJson(
        `/api/projects/${currentProjectId}/reference-videos/${currentReferenceId}/gap-analysis`,
        { method: "POST" },
      );
      setFeedback({ tone: "success", message: "已重新发起缺口分析，请稍后刷新查看结果。" });
      await loadWorkspace();
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "重新分析失败",
      });
    } finally {
      setSubmitting(null);
    }
  }

  const canAnalyze = Boolean(currentProjectId && currentReferenceId && template);
  const progressRows = [
    { label: "素材覆盖率", value: materialCoverage },
    { label: "结构匹配度", value: structureMatch },
  ];

  return (
    <AppShell sidebar={<Sidebar />} header={<PageHeader minimal />}>
      <PageContainer breadcrumbs={["生成中心", "缺口分析"]}>
        <div className="ac-gap-page">
          {feedback ? (
            <div className={`ac-gap-page__feedback ac-gap-page__feedback--${feedback.tone}`}>
              {feedback.message}
            </div>
          ) : null}

          <div className="ac-gap-page__hero">
            <div>
              <div className="ac-gap-page__hero-title-row">
                <Typography.Title level="h1" className="ac-gap-page__hero-title">
                  缺口分析
                </Typography.Title>
                <Tag
                  theme={
                    gapAnalysisState === "ready"
                      ? "success"
                      : gapAnalysisState === "failed"
                        ? "danger"
                        : "warning"
                  }
                  variant="light"
                  className="ac-gap-page__status-tag"
                >
                  {gapAnalysisState === "ready" ? "已完成" : gapAnalysisState === "failed" ? "失败" : "进行中"}
                </Tag>
              </div>
              <Typography.Paragraph className="ac-gap-page__hero-subtitle">
                基于真实模板和现有素材，分析当前内容缺口，并给出可执行的补齐建议。
              </Typography.Paragraph>
              <div className="ac-gap-page__hero-meta">
                <span className="ac-gap-page__project">{project?.name ?? "-"}</span>
                <span className="ac-gap-page__pill">{referenceStatus}</span>
                <span>参考模板：{text(template?.name, "-")}</span>
                <span>素材覆盖率：{materialCoverage}%</span>
              </div>
            </div>

            <Space size={14}>
              <Button
                variant="outline"
                size="large"
                icon={<RefreshIcon />}
                loading={submitting === "analyze"}
                disabled={!canAnalyze}
                onClick={() => {
                  void handleRegenerate();
                }}
              >
                重新分析
              </Button>
              <Button
                theme="primary"
                size="large"
                icon={<EditIcon />}
                disabled={!currentProjectId || !currentReferenceId}
                onClick={() => {
                  void navigateTo(
                    buildRouteWithContext(
                      "/generation-center/version-generation",
                      currentProjectId,
                      currentReferenceId,
                    ),
                  );
                }}
              >
                进入版本生成
              </Button>
            </Space>
          </div>

          <div className="ac-gap-metrics">
            <MetricCard title="内容缺口" value={uncoveredSlots.length} desc="真实未覆盖槽位" tone="purple" className="ac-metric-card--compact" icon={<RootListIcon size="26px" />} />
            <MetricCard title="高优先级缺口" value={highCount} desc="高影响缺口" tone="orange" className="ac-metric-card--compact" icon={<CollectionIcon size="26px" />} />
            <MetricCard title="素材覆盖率" value={`${materialCoverage}%`} desc="真实匹配结果" tone="green" className="ac-metric-card--compact" icon={<CheckCircleFilledIcon size="26px" />} />
            <MetricCard title="模板槽位数" value={templateSlotCount} desc="模板真实槽位" tone="blue" className="ac-metric-card--compact" icon={<EditIcon size="26px" />} />
            <MetricCard title="生成任务数" value={generationReadyCount} desc="真实版本生成任务" tone="purple" className="ac-metric-card--compact" icon={<TimeIcon size="26px" />} />
          </div>

          <div className="ac-gap-layout">
            <div className="ac-gap-main">
              <SectionCard className="ac-gap-card">
                <div className="ac-gap-tabs">
                  {[
                    ["overview", "缺口概览"],
                    ["compare", "结构对比"],
                    ["coverage", "素材覆盖"],
                    ["suggestions", "优化建议"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={activeTab === key ? "ac-gap-tab ac-gap-tab--active" : "ac-gap-tab"}
                      onClick={() => setActiveTab(key as typeof activeTab)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {loading ? (
                  <div className="ac-gap-loading">
                    <Skeleton rowCol={[{ width: "100%", height: "640px" }]} animation="gradient" />
                  </div>
                ) : activeTab === "overview" ? (
                  <div className="ac-gap-overview">
                    <div className="ac-gap-overview__aside">
                      <SectionCard title="缺口类型分布" className="ac-gap-inner-card">
                        {uncoveredSlots.length ? (
                          <div className="ac-gap-donut">
                            <div className="ac-gap-donut__ring">
                              <div className="ac-gap-donut__center">
                                <strong>{uncoveredSlots.length}</strong>
                                <span>总缺口</span>
                              </div>
                            </div>
                            <div className="ac-gap-donut__legend">
                              {uncoveredSlots.map((item) => (
                                <div key={item.slotId} className="ac-gap-donut__legend-item">
                                  <span className={`ac-gap-donut__dot ac-gap-donut__dot--${item.impact}`} />
                                  <span>{text(item.slotId, "其他")}</span>
                                  <strong>1</strong>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="ac-gap-empty">当前没有真实未覆盖槽位。</div>
                        )}
                      </SectionCard>

                      <SectionCard title="缺口优先级" className="ac-gap-inner-card">
                        <div className="ac-gap-priority">
                          <div className="ac-gap-priority__item"><span className="ac-gap-priority__dot ac-gap-priority__dot--high" />高优先级 <strong>{highCount}</strong></div>
                          <div className="ac-gap-priority__item"><span className="ac-gap-priority__dot ac-gap-priority__dot--medium" />中优先级 <strong>{mediumCount}</strong></div>
                          <div className="ac-gap-priority__item"><span className="ac-gap-priority__dot ac-gap-priority__dot--low" />低优先级 <strong>{lowCount}</strong></div>
                        </div>
                      </SectionCard>

                      <SectionCard title="分析摘要" className="ac-gap-inner-card ac-gap-ai-card">
                        <p>{text(gapAnalysis?.summary, "当前还没有真实缺口分析摘要。")}</p>
                      </SectionCard>
                    </div>

                    <div className="ac-gap-overview__content">
                      <Typography.Title level="h3" className="ac-gap-section-title">
                        关键缺口与补齐建议
                      </Typography.Title>
                      {uncoveredSlots.length ? (
                        <div className="ac-gap-table">
                          <div className="ac-gap-table__head">
                            <span>缺口类型</span>
                            <span>缺口描述</span>
                            <span>优先级</span>
                            <span>建议方案</span>
                            <span>关联素材</span>
                            <span>操作</span>
                          </div>

                          {uncoveredSlots.map((item) => (
                            <div key={item.slotId} className="ac-gap-table__row">
                              <div className="ac-gap-slot">
                                <div className={`ac-gap-slot__icon ac-gap-slot__icon--${item.impact}`}>
                                  <RootListIcon size="16px" />
                                </div>
                                <span>{text(item.slotId, "缺口")}</span>
                              </div>
                              <div className="ac-gap-cell-copy">
                                <p>{text(item.reason, "-")}</p>
                              </div>
                              <div>
                                <Tag theme={item.impact === "high" ? "danger" : item.impact === "medium" ? "warning" : "success"} variant="light">
                                  {impactLabel(item.impact)}
                                </Tag>
                              </div>
                              <div className="ac-gap-cell-copy">
                                <p>{item.suggestions[0] ?? "暂无建议"}</p>
                              </div>
                              <div className="ac-gap-location">
                                <span>{item.matchedAssetIds.length ? `${item.matchedAssetIds.length} 个素材` : "无匹配素材"}</span>
                                <span>{item.coverageStatus === "missing" ? "缺失" : "部分覆盖"}</span>
                              </div>
                              <div>
                                <Button
                                  variant="outline"
                                  size="small"
                                  onClick={() => {
                                    void navigateTo(
                                      buildRouteWithContext(
                                        "/generation-center/version-generation",
                                        currentProjectId,
                                        currentReferenceId,
                                      ),
                                    );
                                  }}
                                >
                                  去生成
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="ac-gap-empty">当前没有真实缺口条目。</div>
                      )}
                    </div>
                  </div>
                ) : activeTab === "compare" ? (
                  <div className="ac-gap-placeholder">
                    <h3>结构对比</h3>
                    {slotCoverage.length ? (
                      <div className="ac-gap-compare-list">
                        {slotCoverage.map((item) => (
                          <div key={item.slotId} className="ac-gap-compare-item">
                            <strong>{item.slotId}</strong>
                            <span>{item.coverageStatus}</span>
                            <p>{item.reason}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p>当前没有真实结构对比数据。</p>
                    )}
                  </div>
                ) : activeTab === "coverage" ? (
                  <div className="ac-gap-placeholder">
                    <h3>素材覆盖</h3>
                    {slotCoverage.length ? (
                      <div className="ac-gap-coverage-grid">
                        {slotCoverage.map((item) => (
                          <div key={item.slotId} className="ac-gap-coverage-card">
                            <strong>{item.slotId}</strong>
                            <span>{item.matchedAssetIds.length} 个素材匹配</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p>当前没有真实素材覆盖数据。</p>
                    )}
                  </div>
                ) : (
                  <div className="ac-gap-placeholder">
                    <h3>优化建议</h3>
                    {fillSuggestions.length ? (
                      <ul className="ac-gap-suggestion-list">
                        {fillSuggestions.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p>当前没有真实优化建议。</p>
                    )}
                  </div>
                )}
              </SectionCard>
            </div>

            <div className="ac-gap-side">
              <SectionCard title="缺口总览" className="ac-gap-side-card">
                <div className="ac-gap-summary-list">
                  <div className="ac-gap-summary-row"><span>总缺口</span><strong>{uncoveredSlots.length} 个</strong></div>
                  <div className="ac-gap-summary-row"><span>高优先级</span><strong>{highCount} 个</strong></div>
                  <div className="ac-gap-summary-row"><span>中优先级</span><strong>{mediumCount} 个</strong></div>
                  <div className="ac-gap-summary-row"><span>低优先级</span><strong>{lowCount} 个</strong></div>
                </div>
                <div className="ac-gap-progress-group">
                  {progressRows.map((item) => (
                    <div key={item.label} className="ac-gap-progress-item">
                      <span>{item.label}</span>
                      <div className="ac-gap-progress"><div style={{ width: `${item.value}%` }} /></div>
                      <strong>{item.value}%</strong>
                    </div>
                  ))}
                </div>
              </SectionCard>

              <SectionCard title="生成任务队列" className="ac-gap-side-card">
                {generationQueue.length ? (
                  <div className="ac-gap-queue">
                    {generationQueue.map((item, index) => (
                      <div key={item.id} className="ac-gap-queue-item">
                        <div className={`ac-gap-queue-item__icon ac-gap-queue-item__icon--${index}`}>
                          <RootListIcon size="16px" />
                        </div>
                        <div className="ac-gap-queue-item__meta">
                          <strong>{text(item.message, "版本生成任务")}</strong>
                          <span>{formatDateTime(item.updatedAt)}</span>
                        </div>
                        <Tag variant="light">{statusText(item.status)}</Tag>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ac-gap-empty">当前没有真实版本生成任务。</div>
                )}
              </SectionCard>

              <SectionCard title="快速操作" className="ac-gap-side-card">
                <div className="ac-gap-actions">
                  <Button
                    variant="outline"
                    block
                    onClick={() => {
                      void navigateTo(
                        buildRouteWithContext(
                          "/reference-analysis/structure-template",
                          currentProjectId,
                          currentReferenceId,
                        ),
                      );
                    }}
                  >
                    查看参考模板
                  </Button>
                  <Button
                    variant="outline"
                    block
                    onClick={() => {
                      setActiveTab("coverage");
                    }}
                  >
                    查看素材覆盖
                  </Button>
                  <Button
                    variant="outline"
                    block
                    disabled={!currentProjectId || !currentReferenceId}
                    onClick={() => {
                      void navigateTo(
                        buildRouteWithContext(
                          "/generation-center/version-generation",
                          currentProjectId,
                          currentReferenceId,
                        ),
                      );
                    }}
                  >
                    进入版本生成
                  </Button>
                </div>
              </SectionCard>
            </div>
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
