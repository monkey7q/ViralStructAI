"use client";

import { useEffect, useMemo, useState } from "react";
import { Button, Skeleton, Space, Tabs, Typography } from "tdesign-react";
import {
  ChartBarIcon,
  CheckCircleFilledIcon,
  FileCopyIcon,
  PlayCircleIcon,
  RefreshIcon,
} from "tdesign-icons-react";
import { AppShell } from "@/components/ui/app-shell";
import { MetricCard } from "@/components/ui/metric-card";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { SectionCard } from "@/components/ui/section-card";
import { Sidebar } from "@/components/ui/sidebar";
import { StatusTag } from "@/components/ui/status-tag";

type PlainObject = Record<string, unknown>;

type DashboardContext = {
  projectId?: string | null;
  referenceVideoId?: string | null;
};

type ProjectRecord = {
  id: string;
  name: string;
};

type ReferenceVideoRecord = {
  id: string;
  fileName: string;
  durationMs?: number | null;
  fileSize?: string | number;
};

type StructureTemplateRecord = {
  id?: string;
  status?: string;
  name?: string;
  summary?: string;
  templateType?: string;
  applicableScenarios?: string[];
  hookTemplate?: PlainObject | null;
  segmentTemplates?: PlainObject[];
  rhythmTemplate?: PlainObject | null;
  sellingPointFlowTemplate?: PlainObject | null;
  ctaTemplate?: PlainObject | null;
  packagingStyleTemplate?: PlainObject | null;
  materialSlots?: PlainObject[];
  adaptationRules?: PlainObject | null;
  updatedAt?: string;
};

type TemplateSegment = {
  index: number;
  label: string;
  structuralPurpose: string;
  summary: string;
  informationGoal: string;
  transitionRule: string;
  durationMinMs?: number;
  durationMaxMs?: number;
  suggestedVisualTypes: string[];
  requiredSlotIds: string[];
};

type MaterialSlot = {
  slotId: string;
  slotName: string;
  role: string;
  description: string;
  required: boolean;
  preferredAssetTypes: string[];
  coveredBySegmentIndexes: number[];
};

const TEMPLATE_TABS = [
  { value: "overview", label: "模板总览" },
  { value: "hook", label: "Hook 设计" },
  { value: "segment", label: "结构设计" },
  { value: "cta", label: "CTA 设计" },
  { value: "slots", label: "素材槽位" },
  { value: "rules", label: "适配规则" },
] as const;

const TEXT_MAP: Record<string, string> = {
  "Conflict Confrontation Type": "冲突对峙型",
  "Core Selling Point Natural Output": "核心卖点自然输出型",
  "Price Burst Point Stimulation": "价格爆点刺激型",
  "Drama-based E-commerce Conversion Template": "剧情化电商转化模板",
  "Live-room exclusive welfare drainage type": "直播间福利引流型",
  Opening: "开篇铺垫",
  Core: "核心输出",
  "Price Burst Point": "价格爆点",
  "Confrontation conflict": "对峙冲突",
  "sense, let users": "价值递进",
  "strong price": "强价格刺激",
};

function asObject(value: unknown): PlainObject {
  return value && typeof value === "object" ? (value as PlainObject) : {};
}

function asArray<T = unknown>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function text(value: unknown, fallback = "-") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function textOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function formatDateTime(value: unknown, fallback = "-") {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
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
  if (typeof ms !== "number" || ms <= 0) return fallback;
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatRange(minMs?: number, maxMs?: number, fallback = "-") {
  if (typeof minMs !== "number" || typeof maxMs !== "number") return fallback;
  return `${formatDuration(minMs)} - ${formatDuration(maxMs)}`;
}

function fileSizeText(value: unknown) {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return "-";
  if (numeric >= 1024 * 1024 * 1024) return `${(numeric / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (numeric >= 1024 * 1024) return `${(numeric / 1024 / 1024).toFixed(1)} MB`;
  if (numeric >= 1024) return `${Math.round(numeric / 1024)} KB`;
  return `${numeric} B`;
}

function mapKnownEnglish(value: string) {
  return TEXT_MAP[value] ?? value;
}

function displayText(value: unknown, fallback = "-") {
  const normalized = text(value, fallback);
  return normalized === fallback ? fallback : mapKnownEnglish(normalized);
}

function displayArray(values: unknown, fallback = "-") {
  const items = (asArray(values) as string[]).filter(Boolean).map((item) => mapKnownEnglish(item));
  return items.length ? items.join(" / ") : fallback;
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

function toSegmentList(template: StructureTemplateRecord | null): TemplateSegment[] {
  return asArray(template?.segmentTemplates).map((segment, index) => {
    const item = asObject(segment);
    const range = asObject(item.durationMsRange);
    return {
      index: typeof item.index === "number" ? item.index : index + 1,
      label: displayText(item.label, `结构段 ${index + 1}`),
      structuralPurpose: displayText(item.structuralPurpose, "-"),
      summary: text(item.summary, "-"),
      informationGoal: text(item.informationGoal, "-"),
      transitionRule: text(item.transitionRule, "-"),
      durationMinMs: typeof range.minMs === "number" ? range.minMs : undefined,
      durationMaxMs: typeof range.maxMs === "number" ? range.maxMs : undefined,
      suggestedVisualTypes: (asArray(item.suggestedVisualTypes) as string[]).filter(Boolean).map(mapKnownEnglish),
      requiredSlotIds: (asArray(item.requiredSlotIds) as string[]).filter(Boolean),
    };
  });
}

function toMaterialSlots(template: StructureTemplateRecord | null): MaterialSlot[] {
  return asArray(template?.materialSlots).map((slot, index) => {
    const item = asObject(slot);
    return {
      slotId: text(item.slotId, `slot-${index + 1}`),
      slotName: displayText(item.slotName, `素材槽位 ${index + 1}`),
      role: displayText(item.role, "-"),
      description: text(item.description, "-"),
      required: Boolean(item.required),
      preferredAssetTypes: (asArray(item.preferredAssetTypes) as string[]).filter(Boolean).map(mapKnownEnglish),
      coveredBySegmentIndexes: (asArray(item.coveredBySegmentIndexes) as number[]).filter(
        (value) => typeof value === "number",
      ),
    };
  });
}

function createDistribution(items: MaterialSlot[]) {
  const counts = new Map<string, number>();
  for (const slot of items) {
    const key = slot.role || slot.slotName || "未分类";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const entries = Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const total = entries.reduce((sum, item) => sum + item.count, 0);
  const palette = ["#7c4dff", "#2f73ff", "#1cc89a", "#ff9800", "#ff5c93"];
  let offset = 0;
  const gradient = entries.length
    ? `conic-gradient(${entries
        .map((item, index) => {
          const start = total ? (offset / total) * 100 : 0;
          offset += item.count;
          const end = total ? (offset / total) * 100 : 100;
          return `${palette[index % palette.length]} ${start}% ${end}%`;
        })
        .join(", ")})`
    : "conic-gradient(#e6ebf5 0% 100%)";
  return { entries, total, gradient };
}

function buildRouteWithContext(basePath: string, projectId: string, referenceVideoId: string) {
  const query = new URLSearchParams();
  if (projectId) query.set("projectId", projectId);
  if (referenceVideoId) query.set("referenceVideoId", referenceVideoId);
  const suffix = query.toString();
  return suffix ? `${basePath}?${suffix}` : basePath;
}

export function StructureTemplatePage() {
  const [activeTab, setActiveTab] = useState<(typeof TEMPLATE_TABS)[number]["value"]>("overview");
  const [currentProjectId, setCurrentProjectId] = useState("");
  const [currentReferenceVideoId, setCurrentReferenceVideoId] = useState("");
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [referenceVideos, setReferenceVideos] = useState<ReferenceVideoRecord[]>([]);
  const [template, setTemplate] = useState<StructureTemplateRecord | null>(null);
  const [analysis, setAnalysis] = useState<unknown | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<"generate" | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const currentReference = useMemo(
    () => referenceVideos.find((item) => item.id === currentReferenceVideoId) ?? null,
    [currentReferenceVideoId, referenceVideos],
  );

  const previewUrl = useMemo(() => {
    if (!currentProjectId || !currentReferenceVideoId) return null;
    return `/api/projects/${currentProjectId}/reference-videos/${currentReferenceVideoId}/preview`;
  }, [currentProjectId, currentReferenceVideoId]);

  const segments = useMemo(() => toSegmentList(template), [template]);
  const materialSlots = useMemo(() => toMaterialSlots(template), [template]);

  const hookTemplate = useMemo(() => asObject(template?.hookTemplate), [template]);
  const ctaTemplate = useMemo(() => asObject(template?.ctaTemplate), [template]);
  const rhythmTemplate = useMemo(() => asObject(template?.rhythmTemplate), [template]);
  const sellingPointFlowTemplate = useMemo(() => asObject(template?.sellingPointFlowTemplate), [template]);
  const packagingStyleTemplate = useMemo(() => asObject(template?.packagingStyleTemplate), [template]);
  const adaptationRules = useMemo(() => asObject(template?.adaptationRules), [template]);
  const applicableScenarios = useMemo(
    () => (asArray(template?.applicableScenarios) as string[]).filter(Boolean).map(mapKnownEnglish),
    [template],
  );

  const mustKeepRules = useMemo(() => (asArray(adaptationRules.mustKeep) as string[]).filter(Boolean), [adaptationRules]);
  const shouldKeepRules = useMemo(() => (asArray(adaptationRules.shouldKeep) as string[]).filter(Boolean), [adaptationRules]);
  const canAdaptRules = useMemo(() => (asArray(adaptationRules.canAdapt) as string[]).filter(Boolean), [adaptationRules]);
  const avoidRules = useMemo(() => (asArray(adaptationRules.avoid) as string[]).filter(Boolean), [adaptationRules]);

  const distribution = useMemo(() => createDistribution(materialSlots), [materialSlots]);
  const canGenerateTemplate = Boolean(currentProjectId && currentReferenceVideoId && analysis);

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
      // ignore
    }
  }

  async function resolveContext() {
    const payload = await requestOptional<{ data?: { context?: DashboardContext } }>("/api/dashboard/context");
    return payload?.data?.context ?? {};
  }

  async function loadWorkspace() {
    setLoading(true);
    setFeedback(null);
    try {
      const [{ data: projectsData }, context] = await Promise.all([
        requestJson<{ data?: { projects?: ProjectRecord[] } }>("/api/projects"),
        resolveContext(),
      ]);
      const projects = projectsData?.projects ?? [];
      const nextProjectId =
        (context.projectId && projects.some((item) => item.id === context.projectId) && context.projectId)
        || projects[0]?.id
        || "";

      if (!nextProjectId) {
        setProject(null);
        setReferenceVideos([]);
        setTemplate(null);
        setAnalysis(null);
        setCurrentProjectId("");
        setCurrentReferenceVideoId("");
        return;
      }

      const [projectPayload, referencesPayload] = await Promise.all([
        requestJson<{ data?: { project?: ProjectRecord } }>(`/api/projects/${nextProjectId}`),
        requestJson<{ data?: { referenceVideos?: ReferenceVideoRecord[] } }>(`/api/projects/${nextProjectId}/reference-videos`),
      ]);

      const nextReferences = referencesPayload.data?.referenceVideos ?? [];
      const nextReferenceId =
        (context.referenceVideoId &&
          nextReferences.some((item) => item.id === context.referenceVideoId) &&
          context.referenceVideoId)
        || nextReferences[0]?.id
        || "";

      setCurrentProjectId(nextProjectId);
      setCurrentReferenceVideoId(nextReferenceId);
      setProject(projectPayload.data?.project ?? null);
      setReferenceVideos(nextReferences);

      if (!nextReferenceId) {
        setTemplate(null);
        setAnalysis(null);
        await persistContext(nextProjectId, "");
        return;
      }

      const [templatePayload, analysisPayload] = await Promise.all([
        requestOptional<{ data?: { structureTemplate?: StructureTemplateRecord } }>(
          `/api/projects/${nextProjectId}/reference-videos/${nextReferenceId}/template`,
        ),
        requestOptional<{ data?: { analysis?: unknown } }>(
          `/api/projects/${nextProjectId}/reference-videos/${nextReferenceId}/analysis`,
        ),
      ]);

      setTemplate(templatePayload?.data?.structureTemplate ?? null);
      setAnalysis(analysisPayload?.data?.analysis ?? null);
      await persistContext(nextProjectId, nextReferenceId);
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "结构模板页面数据加载失败",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadWorkspace();
  }, []);

  async function handleGenerateTemplate() {
    if (!currentProjectId || !currentReferenceVideoId) {
      setFeedback({ tone: "error", message: "当前没有可用的参考视频。" });
      return;
    }
    setSubmitting("generate");
    setFeedback(null);
    try {
      await requestJson(`/api/projects/${currentProjectId}/reference-videos/${currentReferenceVideoId}/template`, {
        method: "POST",
      });
      setFeedback({
        tone: "success",
        message: template ? "已发起重新生成模板，请稍后刷新查看结果。" : "已发起结构模板生成，请稍后刷新查看结果。",
      });
      await loadWorkspace();
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "结构模板生成失败",
      });
    } finally {
      setSubmitting(null);
    }
  }

  async function navigateTo(path: string) {
    await persistContext(currentProjectId, currentReferenceVideoId);
    window.location.assign(path);
  }

  const headerTitle = displayText(template?.name, project?.name ? `${project.name} - 结构模板` : "结构模板");
  const headerSummary = textOrNull(template?.summary) ?? "当前参考视频还没有真实模板摘要，生成结构模板后这里会显示真实内容。";
  const templateStatus = textOrNull(template?.status) ?? "processing";
  const generationTime = formatDateTime(template?.updatedAt);
  const templateType = displayText(template?.templateType, "-");

  const metrics = [
    {
      title: "Hook 方式",
      value: displayText(hookTemplate.hookType, "-"),
      desc: text(hookTemplate.goal, "暂无 Hook 目标"),
      tone: "purple" as const,
    },
    {
      title: "结构段数",
      value: segments.length ? `${segments.length} 段` : "-",
      desc: segments.length ? "真实结构抽象结果" : "暂无结构段数据",
      tone: "blue" as const,
    },
    {
      title: "素材槽位",
      value: materialSlots.length ? `${materialSlots.length} 个` : "-",
      desc: materialSlots.length ? "真实可替换素材位" : "暂无素材槽位",
      tone: "green" as const,
    },
    {
      title: "适配规则",
      value: `${mustKeepRules.length + shouldKeepRules.length + canAdaptRules.length + avoidRules.length || "-"}`,
      desc: mustKeepRules.length + shouldKeepRules.length + canAdaptRules.length + avoidRules.length
        ? "真实适配规则结果"
        : "暂无适配规则",
      tone: "orange" as const,
    },
    {
      title: "CTA 方式",
      value: displayText(ctaTemplate.ctaType, "-"),
      desc: text(ctaTemplate.triggerCondition, "暂无 CTA 信息"),
      tone: "purple" as const,
    },
    {
      title: "模板类型",
      value: templateType,
      desc: template?.templateType ? "结构模板主类型" : "暂无模板类型",
      tone: "orange" as const,
    },
  ];

  const highlightRows = [
    ...mustKeepRules.map((detail) => ({ title: "必须保留", detail })),
    ...shouldKeepRules.map((detail) => ({ title: "建议保留", detail })),
    ...canAdaptRules.map((detail) => ({ title: "可适配调整", detail })),
    ...avoidRules.map((detail) => ({ title: "需要规避", detail })),
  ].slice(0, 5);

  return (
    <AppShell sidebar={<Sidebar />} header={<PageHeader minimal />}>
      <PageContainer breadcrumbs={["参考分析", "结构模板"]}>
        <div className="ac-template-page">
          {feedback ? (
            <div className={`ac-template-page__feedback ac-template-page__feedback--${feedback.tone}`}>
              {feedback.message}
            </div>
          ) : null}

          <div className="ac-template-page__hero">
            <div className="ac-template-page__hero-main">
              <div
                className={`ac-template-page__cover${previewUrl ? "" : " ac-template-page__cover--empty"}`}
                style={previewUrl ? { backgroundImage: `url("${previewUrl}")` } : undefined}
              >
                <div className="ac-template-page__duration">
                  <PlayCircleIcon size="14px" />
                  <span>{formatDuration(currentReference?.durationMs)}</span>
                </div>
              </div>

              <div className="ac-template-page__hero-copy">
                <div className="ac-template-page__hero-title-row">
                  <Typography.Title level="h1" className="ac-template-page__hero-title">
                    {headerTitle}
                  </Typography.Title>
                  <StatusTag value={templateStatus} />
                </div>
                <Typography.Paragraph className="ac-template-page__hero-subtitle">
                  {headerSummary}
                </Typography.Paragraph>
                <div className="ac-template-page__hero-meta">
                  <span>生成时间：{generationTime}</span>
                  <span>基于分析：<strong>{project?.name ? `${project.name} -> 参考视频分析` : "参考视频分析"}</strong></span>
                  <span>模板类型：{templateType}</span>
                </div>
              </div>
            </div>

            <Space size={14}>
              <Button
                variant="outline"
                size="large"
                icon={<RefreshIcon />}
                loading={submitting === "generate"}
                disabled={!canGenerateTemplate}
                onClick={() => void handleGenerateTemplate()}
              >
                {template ? "重新生成模板" : "生成结构模板"}
              </Button>
            </Space>
          </div>

          <Tabs
            className="ac-template-tabs"
            value={activeTab}
            onChange={(value) => setActiveTab(String(value) as (typeof TEMPLATE_TABS)[number]["value"])}
          >
            <Tabs.TabPanel value="overview" label="模板总览">
              <div className="ac-template-page__layout">
                <div className="ac-template-page__main">
                  <SectionCard
                    title="模板总览"
                    subtitle="这里展示当前参考视频生成出的真实结构模板；没有模板时会显示真实空态。"
                    className="ac-template-card"
                  >
                    {loading ? (
                      <Skeleton rowCol={[{ width: "100%", height: "220px" }]} animation="gradient" />
                    ) : (
                      <div className="ac-template-metrics">
                        {metrics.map((item) => (
                          <MetricCard
                            key={item.title}
                            title={item.title}
                            value={item.value}
                            desc={item.desc}
                            descTooltip={item.desc}
                            tone={item.tone}
                            className="ac-metric-card--template"
                          />
                        ))}
                      </div>
                    )}
                  </SectionCard>

                  <SectionCard title={`结构总览（${segments.length} 段）`} subtitle="真实模板段落结构与信息目标。" className="ac-template-card">
                    {segments.length ? (
                      <>
                        <div className="ac-template-segments">
                          {segments.map((segment, index) => (
                            <div key={`${segment.index}-${segment.label}`} className="ac-template-segment-card">
                              <div className="ac-template-segment-card__head">
                                <div className={`ac-template-segment-card__index ac-template-segment-card__index--${index % 5}`}>
                                  {segment.index}
                                </div>
                                <div className="ac-template-segment-card__head-copy">
                                  <div className="ac-ui-tooltip" data-tooltip={segment.label}>
                                    <div className="ac-template-segment-card__title">{segment.label}</div>
                                  </div>
                                  <div className="ac-template-segment-card__time">
                                    {formatRange(segment.durationMinMs, segment.durationMaxMs)}
                                  </div>
                                </div>
                              </div>
                              <div className={`ac-template-segment-card__tag ac-template-segment-card__tag--${index % 5}`}>
                                {segment.structuralPurpose}
                              </div>
                              <div className="ac-ui-tooltip" data-tooltip={segment.summary}>
                                <div className="ac-template-segment-card__summary">{segment.summary}</div>
                              </div>
                              <div className="ac-ui-tooltip" data-tooltip={segment.informationGoal}>
                                <div className="ac-template-segment-card__meta">{segment.informationGoal}</div>
                              </div>
                              <div className="ac-template-segment-card__slots">槽位：{segment.requiredSlotIds.length} 个</div>
                            </div>
                          ))}
                        </div>
                        <div className="ac-template-segments__foot">
                          <span>总时长：{formatDuration(currentReference?.durationMs)}</span>
                          <span>来源视频：{text(currentReference?.fileName, "-")}</span>
                        </div>
                      </>
                    ) : (
                      <div className="ac-template-empty">当前还没有真实结构段结果。</div>
                    )}
                  </SectionCard>

                  <SectionCard title="关键特点" className="ac-template-card">
                    {highlightRows.length ? (
                      <div className="ac-template-highlights">
                        {highlightRows.map((item, index) => (
                          <div key={`${item.title}-${index}`} className="ac-template-highlight-card">
                            <div className={`ac-template-highlight-card__icon ac-template-highlight-card__icon--${index % 5}`}>
                              {index === 0 ? <ChartBarIcon size="18px" /> : index === 1 ? <FileCopyIcon size="18px" /> : <CheckCircleFilledIcon size="18px" />}
                            </div>
                            <div className="ac-template-highlight-card__title">{item.title}</div>
                            <div className="ac-ui-tooltip" data-tooltip={item.detail}>
                              <div className="ac-template-highlight-card__detail">{item.detail}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="ac-template-empty">当前没有真实规则亮点可展示。</div>
                    )}
                  </SectionCard>

                  <SectionCard title="适用建议" className="ac-template-card">
                    {applicableScenarios.length ? (
                      <div className="ac-template-scenarios">
                        {applicableScenarios.map((scenario) => (
                          <span key={scenario} className="ac-template-scenario-chip">
                            <CheckCircleFilledIcon size="14px" />
                            {scenario}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="ac-template-empty">当前没有真实适用场景数据。</div>
                    )}
                  </SectionCard>
                </div>

                <div className="ac-template-page__side">
                  <SectionCard title="模板概览" className="ac-template-side-card">
                    <div className="ac-template-info-list">
                      <div className="ac-template-info-list__row"><span>模板名称</span><strong>{headerTitle}</strong></div>
                      <div className="ac-template-info-list__row"><span>基于视频</span><strong>{text(currentReference?.fileName, "-")}</strong></div>
                      <div className="ac-template-info-list__row"><span>视频时长</span><strong>{formatDuration(currentReference?.durationMs)}</strong></div>
                      <div className="ac-template-info-list__row"><span>文件大小</span><strong>{fileSizeText(currentReference?.fileSize)}</strong></div>
                      <div className="ac-template-info-list__row"><span>生成时间</span><strong>{generationTime}</strong></div>
                      <div className="ac-template-info-list__row"><span>模板类型</span><strong>{templateType}</strong></div>
                    </div>
                  </SectionCard>

                  <SectionCard title="素材槽位分布" className="ac-template-side-card">
                    {distribution.total ? (
                      <div className="ac-template-distribution">
                        <div className="ac-template-distribution__chart">
                          <div className="ac-template-distribution__ring" style={{ backgroundImage: distribution.gradient }} />
                          <div className="ac-template-distribution__center">
                            <strong>{distribution.total}</strong>
                            <span>总槽位</span>
                          </div>
                        </div>
                        <div className="ac-template-distribution__legend">
                          {distribution.entries.map((item, index) => (
                            <div key={item.label} className="ac-template-distribution__legend-item">
                              <div className={`ac-template-distribution__dot ac-template-distribution__dot--${index}`} />
                              <span>{item.label}</span>
                              <strong>{item.count}</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="ac-template-empty">当前没有真实槽位分布数据。</div>
                    )}
                  </SectionCard>

                  <SectionCard title="快速操作" className="ac-template-side-card">
                    <div className="ac-template-actions">
                      <Button
                        variant="outline"
                        onClick={() => void navigateTo(buildRouteWithContext("/reference-analysis/video-analysis", currentProjectId, currentReferenceVideoId))}
                      >
                        查看视频分析
                      </Button>
                      <Button
                        variant="outline"
                        loading={submitting === "generate"}
                        disabled={!canGenerateTemplate}
                        onClick={() => void handleGenerateTemplate()}
                      >
                        {template ? "重新生成模板" : "生成结构模板"}
                      </Button>
                    </div>
                  </SectionCard>
                </div>
              </div>
            </Tabs.TabPanel>

            <Tabs.TabPanel value="hook" label="Hook 设计">
              <SectionCard title="Hook 设计" className="ac-template-card">
                {Object.keys(hookTemplate).length ? (
                  <div className="ac-template-detail-grid">
                    <div className="ac-template-detail-panel">
                      <div className="ac-template-detail-panel__label">Hook 类型</div>
                      <div className="ac-template-detail-panel__value">{displayText(hookTemplate.hookType, "-")}</div>
                    </div>
                    <div className="ac-template-detail-panel">
                      <div className="ac-template-detail-panel__label">目标</div>
                      <div className="ac-template-detail-panel__value">{text(hookTemplate.goal, "-")}</div>
                    </div>
                    <div className="ac-template-detail-panel ac-template-detail-panel--wide">
                      <div className="ac-template-detail-panel__label">机制说明</div>
                      <div className="ac-template-detail-panel__value">{text(hookTemplate.mechanism, "-")}</div>
                    </div>
                    <div className="ac-template-detail-panel ac-template-detail-panel--wide">
                      <div className="ac-template-detail-panel__label">必须保留</div>
                      <div className="ac-template-detail-panel__value">{displayArray(hookTemplate.mustKeep)}</div>
                    </div>
                  </div>
                ) : (
                  <div className="ac-template-empty">当前没有真实 Hook 设计数据。</div>
                )}
              </SectionCard>
            </Tabs.TabPanel>

            <Tabs.TabPanel value="segment" label="结构设计">
              <SectionCard title="结构设计" className="ac-template-card">
                {segments.length ? (
                  <div className="ac-template-detail-list">
                    {segments.map((segment) => (
                      <div key={`${segment.index}-${segment.label}`} className="ac-template-detail-item">
                        <div className="ac-template-detail-item__head">
                          <strong>{segment.index}. {segment.label}</strong>
                          <span>{formatRange(segment.durationMinMs, segment.durationMaxMs)}</span>
                        </div>
                        <div className="ac-template-detail-item__sub">{segment.structuralPurpose}</div>
                        <div className="ac-template-detail-item__body">{segment.summary}</div>
                        <div className="ac-template-detail-item__meta">信息目标：{segment.informationGoal}</div>
                        <div className="ac-template-detail-item__meta">转场规则：{segment.transitionRule}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ac-template-empty">当前没有真实结构设计数据。</div>
                )}
              </SectionCard>
            </Tabs.TabPanel>

            <Tabs.TabPanel value="cta" label="CTA 设计">
              <SectionCard title="CTA 设计" className="ac-template-card">
                {Object.keys(ctaTemplate).length ? (
                  <div className="ac-template-detail-grid">
                    <div className="ac-template-detail-panel">
                      <div className="ac-template-detail-panel__label">CTA 类型</div>
                      <div className="ac-template-detail-panel__value">{displayText(ctaTemplate.ctaType, "-")}</div>
                    </div>
                    <div className="ac-template-detail-panel">
                      <div className="ac-template-detail-panel__label">触发条件</div>
                      <div className="ac-template-detail-panel__value">{text(ctaTemplate.triggerCondition, "-")}</div>
                    </div>
                    <div className="ac-template-detail-panel ac-template-detail-panel--wide">
                      <div className="ac-template-detail-panel__label">呈现位置</div>
                      <div className="ac-template-detail-panel__value">{displayText(ctaTemplate.placement, "-")}</div>
                    </div>
                    <div className="ac-template-detail-panel ac-template-detail-panel--wide">
                      <div className="ac-template-detail-panel__label">必须保留</div>
                      <div className="ac-template-detail-panel__value">{displayArray(ctaTemplate.mustKeep)}</div>
                    </div>
                  </div>
                ) : (
                  <div className="ac-template-empty">当前没有真实 CTA 设计数据。</div>
                )}
              </SectionCard>
            </Tabs.TabPanel>

            <Tabs.TabPanel value="slots" label="素材槽位">
              <SectionCard title="素材槽位" className="ac-template-card">
                {materialSlots.length ? (
                  <div className="ac-template-slot-list">
                    {materialSlots.map((slot) => (
                      <div key={slot.slotId} className="ac-template-slot-item">
                        <div className="ac-template-slot-item__title">{slot.slotName}</div>
                        <div className="ac-template-slot-item__role">{slot.role}</div>
                        <div className="ac-template-slot-item__meta">{slot.description}</div>
                        <div className="ac-template-slot-item__meta">偏好素材：{slot.preferredAssetTypes.join(" / ") || "-"}</div>
                        <div className="ac-template-slot-item__meta">
                          覆盖段落：{slot.coveredBySegmentIndexes.length ? slot.coveredBySegmentIndexes.join("、") : "-"}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ac-template-empty">当前没有真实素材槽位数据。</div>
                )}
              </SectionCard>
            </Tabs.TabPanel>

            <Tabs.TabPanel value="rules" label="适配规则">
              <SectionCard title="适配规则" className="ac-template-card">
                {mustKeepRules.length || shouldKeepRules.length || canAdaptRules.length || avoidRules.length ? (
                  <div className="ac-template-rules-grid">
                    <div className="ac-template-rules-panel">
                      <div className="ac-template-rules-panel__title">必须保留</div>
                      {mustKeepRules.length ? <ul className="ac-template-bullet-list">{mustKeepRules.map((rule) => <li key={rule}>{rule}</li>)}</ul> : <div className="ac-template-empty ac-template-empty--compact">暂无规则</div>}
                    </div>
                    <div className="ac-template-rules-panel">
                      <div className="ac-template-rules-panel__title">建议保留</div>
                      {shouldKeepRules.length ? <ul className="ac-template-bullet-list">{shouldKeepRules.map((rule) => <li key={rule}>{rule}</li>)}</ul> : <div className="ac-template-empty ac-template-empty--compact">暂无规则</div>}
                    </div>
                    <div className="ac-template-rules-panel">
                      <div className="ac-template-rules-panel__title">可适配调整</div>
                      {canAdaptRules.length ? <ul className="ac-template-bullet-list">{canAdaptRules.map((rule) => <li key={rule}>{rule}</li>)}</ul> : <div className="ac-template-empty ac-template-empty--compact">暂无规则</div>}
                    </div>
                    <div className="ac-template-rules-panel">
                      <div className="ac-template-rules-panel__title">需要规避</div>
                      {avoidRules.length ? <ul className="ac-template-bullet-list">{avoidRules.map((rule) => <li key={rule}>{rule}</li>)}</ul> : <div className="ac-template-empty ac-template-empty--compact">暂无规则</div>}
                    </div>
                  </div>
                ) : (
                  <div className="ac-template-empty">当前没有真实适配规则数据。</div>
                )}
              </SectionCard>
            </Tabs.TabPanel>
          </Tabs>
        </div>
      </PageContainer>
    </AppShell>
  );
}
