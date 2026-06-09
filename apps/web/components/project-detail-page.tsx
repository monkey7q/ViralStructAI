"use client";

import { startTransition, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Divider, Skeleton, Space, Tag, Typography } from "tdesign-react";
import {
  BrowseIcon,
  CheckCircleFilledIcon,
  ChevronRightIcon,
  EditIcon,
  MoreIcon,
  PlayCircleIcon,
  SettingIcon,
  TimeIcon,
} from "tdesign-icons-react";
import { AppShell } from "@/components/ui/app-shell";
import { MetricCard } from "@/components/ui/metric-card";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { SectionCard } from "@/components/ui/section-card";
import { Sidebar } from "@/components/ui/sidebar";
import { StatusTag } from "@/components/ui/status-tag";

type PlainObject = Record<string, unknown>;

type ProjectDetailPageProps = {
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
  description?: string | null;
  coverUrl?: string | null;
  tags?: string[];
  createdAt?: string;
  updatedAt?: string;
};

type ReferenceVideoRecord = {
  id: string;
  fileName: string;
  status?: string;
  preprocessStatus?: string;
  fileSize?: string | number;
  durationMs?: number | null;
  createdAt?: string;
  updatedAt?: string;
};

type UserAssetRecord = {
  id: string;
  fileName: string;
  assetType?: string;
  status?: string;
  preprocessStatus?: string;
  createdAt?: string;
  updatedAt?: string;
};

type TaskRecord = {
  id: string;
  type?: string;
  status?: string;
  stage?: string | null;
  message?: string | null;
  referenceVideoId?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

type ProjectActivity = {
  id: string;
  type:
    | "project_created"
    | "reference_uploaded"
    | "analysis_completed"
    | "template_generated"
    | "assets_uploaded"
    | "asset_understanding_completed"
    | "gap_analysis_completed"
    | "generation_completed"
    | "evaluation_completed"
    | "timeline_completed"
    | "task_failed";
  title: string;
  meta: string;
  occurredAt: string;
  route?: string | null;
  referenceVideoId?: string | null;
  generationVersionId?: string | null;
  taskId?: string | null;
};

type FeedbackState = {
  tone: "success" | "error";
  message: string;
} | null;

type ProjectEditFormState = {
  name: string;
  description: string;
  coverUrl: string;
  tagsText: string;
};

type StageItem = {
  key: string;
  index: number;
  title: string;
  subtitle: string;
  state: "done" | "current" | "pending";
};

const STAGE_DEFINITIONS = [
  { key: "preprocess", title: "1 预处理", subtitle: "参考视频与素材" },
  { key: "analysis", title: "2 分析", subtitle: "参考视频分析" },
  { key: "template", title: "3 模板", subtitle: "结构模板生成" },
  { key: "understanding", title: "4 素材理解", subtitle: "素材能力识别" },
  { key: "gap", title: "5 缺口分析", subtitle: "缺口识别与建议" },
  { key: "generation", title: "6 版本生成", subtitle: "迁移版本方案" },
  { key: "evaluation", title: "7 评估", subtitle: "效果评估" },
  { key: "timeline", title: "8 时间线", subtitle: "时间线计划" },
] as const;

function asObject(value: unknown): PlainObject {
  return value && typeof value === "object" ? (value as PlainObject) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown, fallback = "-") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function formatDateTime(value: unknown, fallback = "-") {
  if (typeof value !== "string" || !value.trim()) {
    return fallback;
  }

  const normalized = value.replace("T", " ");
  return normalized.length >= 16 ? normalized.slice(0, 16) : normalized;
}

function formatDuration(ms?: number | null) {
  if (typeof ms !== "number" || ms <= 0) {
    return "-";
  }

  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function fileSizeText(value: unknown) {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return "-";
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

function computeCoverageRate(gapAnalysis: unknown | null) {
  const gapData = asObject(gapAnalysis);
  const slotCoverage = asArray(gapData.slotCoverage);

  if (slotCoverage.length > 0) {
    const covered = slotCoverage.filter((item) => asObject(item).coverageStatus === "covered").length;
    const partial = slotCoverage.filter((item) => asObject(item).coverageStatus === "partial").length;
    const score = covered + partial * 0.5;
    return `${Math.round((score / slotCoverage.length) * 100)}%`;
  }

  const coveredSlots = asArray(gapData.coveredSlots).length;
  const partialSlots = asArray(gapData.partialSlots).length;
  const missingSlots = asArray(gapData.missingSlots).length;
  const total = coveredSlots + partialSlots + missingSlots;

  if (total <= 0) {
    return "-";
  }

  return `${Math.round(((coveredSlots + partialSlots * 0.5) / total) * 100)}%`;
}

function buildStageItems(input: {
  hasReference: boolean;
  analysis: unknown | null;
  template: unknown | null;
  userAssets: UserAssetRecord[];
  gapAnalysis: unknown | null;
  generations: unknown[];
  evaluation: unknown | null;
  timeline: unknown | null;
}): StageItem[] {
  const activeIndex = input.timeline
    ? 8
    : input.evaluation
      ? 7
      : input.generations.length > 0
        ? 6
        : input.gapAnalysis
          ? 5
          : input.userAssets.length > 0
            ? 4
            : input.template
              ? 3
              : input.analysis
                ? 2
                : input.hasReference
                  ? 1
                  : 0;

  return STAGE_DEFINITIONS.map((item, index) => {
    const step = index + 1;
    return {
      ...item,
      index: step,
      state: step < activeIndex ? "done" : step === activeIndex ? "current" : "pending",
    };
  });
}

function buildNextRoute(input: {
  reference: ReferenceVideoRecord | null;
  analysis: unknown | null;
  template: unknown | null;
  userAssets: UserAssetRecord[];
  gapAnalysis: unknown | null;
  generations: unknown[];
  evaluation: unknown | null;
  timeline: unknown | null;
}) {
  if (!input.reference || !input.analysis) {
    return "/reference-analysis/video-analysis";
  }

  if (!input.template) {
    return "/reference-analysis/structure-template";
  }

  if (input.userAssets.length === 0) {
    return "/asset-library/asset-management";
  }

  if (!input.gapAnalysis) {
    return "/generation-center/gap-analysis";
  }

  if (input.generations.length === 0) {
    return "/generation-center/version-generation";
  }

  if (!input.evaluation) {
    return "/timeline";
  }

  return "/timeline";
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

export function ProjectDetailPage({
  defaultProjectId,
  defaultReferenceVideoId,
}: ProjectDetailPageProps) {
  const router = useRouter();
  const [currentProjectId, setCurrentProjectId] = useState(defaultProjectId ?? "");
  const [currentReferenceVideoId, setCurrentReferenceVideoId] = useState(defaultReferenceVideoId ?? "");
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [referenceVideos, setReferenceVideos] = useState<ReferenceVideoRecord[]>([]);
  const [userAssets, setUserAssets] = useState<UserAssetRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [activities, setActivities] = useState<ProjectActivity[]>([]);
  const [analysis, setAnalysis] = useState<unknown | null>(null);
  const [template, setTemplate] = useState<unknown | null>(null);
  const [gapAnalysis, setGapAnalysis] = useState<unknown | null>(null);
  const [generations, setGenerations] = useState<unknown[]>([]);
  const [evaluation, setEvaluation] = useState<unknown | null>(null);
  const [timeline, setTimeline] = useState<unknown | null>(null);
  const [loading, setLoading] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [editForm, setEditForm] = useState<ProjectEditFormState>({
    name: "",
    description: "",
    coverUrl: "",
    tagsText: "",
  });

  const currentReference = useMemo(
    () => referenceVideos.find((item) => item.id === currentReferenceVideoId) ?? referenceVideos[0] ?? null,
    [currentReferenceVideoId, referenceVideos],
  );

  const stageItems = useMemo(
    () =>
      buildStageItems({
        hasReference: Boolean(currentReference),
        analysis,
        template,
        userAssets,
        gapAnalysis,
        generations,
        evaluation,
        timeline,
      }),
    [analysis, currentReference, evaluation, gapAnalysis, generations, template, timeline, userAssets],
  );

  const latestVersionButtons = useMemo(
    () =>
      generations
        .slice(0, 3)
        .map((item, index) => text(asObject(item).versionType, `version_${index + 1}`)),
    [generations],
  );

  const projectMetrics = useMemo(
    () => [
      {
        title: "参考视频",
        value: referenceVideos.length,
        desc: "当前项目",
        tone: "blue" as const,
      },
      {
        title: "用户素材",
        value: userAssets.length,
        desc: "当前项目",
        tone: "green" as const,
      },
    ],
    [referenceVideos.length, userAssets.length],
  );

  const nextRoute = useMemo(
    () =>
      buildNextRoute({
        reference: currentReference,
        analysis,
        template,
        userAssets,
        gapAnalysis,
        generations,
        evaluation,
        timeline,
      }),
    [analysis, currentReference, evaluation, gapAnalysis, generations, template, timeline, userAssets],
  );

  function syncEditForm(nextProject: ProjectRecord | null) {
    setEditForm({
      name: nextProject?.name ?? "",
      description: nextProject?.description ?? "",
      coverUrl: nextProject?.coverUrl ?? "",
      tagsText: nextProject?.tags?.join(", ") ?? "",
    });
  }

  function openEditPanel() {
    syncEditForm(project);
    setFeedback(null);
    setIsEditing(true);
  }

  function closeEditPanel() {
    setIsEditing(false);
    syncEditForm(project);
  }

  function updateEditField(field: keyof ProjectEditFormState, value: string) {
    setEditForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function saveProjectEdits() {
    if (!currentProjectId) {
      setFeedback({ tone: "error", message: "当前没有可编辑的项目。" });
      return;
    }

    const normalizedName = editForm.name.trim();
    if (!normalizedName) {
      setFeedback({ tone: "error", message: "项目名称不能为空。" });
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      const payload = await requestJson<{ data?: { project?: ProjectRecord } }>(`/api/projects/${currentProjectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: normalizedName,
          description: editForm.description.trim() || null,
          coverUrl: editForm.coverUrl.trim() || null,
          tags: editForm.tagsText
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
        }),
      });

      const nextProject = payload.data?.project ?? null;
      setProject(nextProject);
      syncEditForm(nextProject);
      setIsEditing(false);
      setFeedback({ tone: "success", message: "项目信息已更新。" });
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "项目信息更新失败。",
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function loadContext() {
    const payload = await requestOptional<{ data?: { context?: DashboardContext } }>("/api/dashboard/context");
    return payload?.data?.context ?? null;
  }

  async function persistContext(input: Partial<DashboardContext>) {
    await requestJson("/api/dashboard/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  }

  async function navigateWithContext(route: string) {
    try {
      await persistContext({
        projectId: currentProjectId || null,
        referenceVideoId: currentReferenceVideoId || null,
      });
    } catch {
      // Keep navigation usable even if context persistence fails.
    }

    router.push(route);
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
      setUserAssets([]);
      setTasks([]);
      setActivities([]);
      setCurrentReferenceVideoId("");
      return "";
    }

    const [projectPayload, referencePayload, assetPayload, taskPayload, activityPayload] = await Promise.all([
      requestJson<{ data?: { project?: ProjectRecord } }>(`/api/projects/${projectId}`),
      requestJson<{ data?: { referenceVideos?: ReferenceVideoRecord[] } }>(
        `/api/projects/${projectId}/reference-videos`,
      ),
      requestJson<{ data?: { userAssets?: UserAssetRecord[] } }>(`/api/projects/${projectId}/assets`),
      requestJson<{ data?: { tasks?: TaskRecord[] } }>(`/api/projects/${projectId}/tasks`),
      requestJson<{ data?: { activities?: ProjectActivity[] } }>(`/api/projects/${projectId}/activity`),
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
    setUserAssets(assetPayload.data?.userAssets ?? []);
    setTasks(taskPayload.data?.tasks ?? []);
    setActivities(activityPayload.data?.activities ?? []);

    if (nextReferenceId !== currentReferenceVideoId) {
      setCurrentReferenceVideoId(nextReferenceId);
    }

    return nextReferenceId;
  }

  async function loadReferenceWorkspace(projectId: string, referenceVideoId: string) {
    if (!projectId || !referenceVideoId) {
      setAnalysis(null);
      setTemplate(null);
      setGapAnalysis(null);
      setGenerations([]);
      setEvaluation(null);
      setTimeline(null);
      return;
    }

    const [
      analysisPayload,
      templatePayload,
      gapPayload,
      generationsPayload,
      evaluationPayload,
      timelinePayload,
    ] = await Promise.all([
      requestOptional<{ data?: { analysis?: unknown } }>(
        `/api/projects/${projectId}/reference-videos/${referenceVideoId}/analysis`,
      ),
      requestOptional<{ data?: { structureTemplate?: unknown } }>(
        `/api/projects/${projectId}/reference-videos/${referenceVideoId}/template`,
      ),
      requestOptional<{ data?: { gapAnalysis?: unknown } }>(
        `/api/projects/${projectId}/reference-videos/${referenceVideoId}/gap-analysis`,
      ),
      requestJson<{ data?: { generationVersions?: unknown[] } }>(
        `/api/projects/${projectId}/reference-videos/${referenceVideoId}/generations`,
      ),
      requestOptional<{ data?: { evaluationResult?: unknown } }>(
        `/api/projects/${projectId}/reference-videos/${referenceVideoId}/evaluation`,
      ),
      requestOptional<{ data?: { timelinePlan?: unknown } }>(
        `/api/projects/${projectId}/reference-videos/${referenceVideoId}/timeline`,
      ),
    ]);

    setAnalysis(analysisPayload?.data?.analysis ?? null);
    setTemplate(templatePayload?.data?.structureTemplate ?? null);
    setGapAnalysis(gapPayload?.data?.gapAnalysis ?? null);
    setGenerations(generationsPayload.data?.generationVersions ?? []);
    setEvaluation(evaluationPayload?.data?.evaluationResult ?? null);
    setTimeline(timelinePayload?.data?.timelinePlan ?? null);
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
        await loadReferenceWorkspace(effectiveProjectId, effectiveReferenceId);
      } else {
        setAnalysis(null);
        setTemplate(null);
        setGapAnalysis(null);
        setGenerations([]);
        setEvaluation(null);
        setTimeline(null);
      }
    } finally {
      setLoading(false);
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

  useEffect(() => {
    if (!currentProjectId) return;
    startTransition(() => {
      void refreshWorkspace({
        preferredProjectId: currentProjectId,
        preferredReferenceId: currentReferenceVideoId || defaultReferenceVideoId,
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProjectId]);

  const gapData = asObject(gapAnalysis);
  const coveredSlots = asArray(gapData.coveredSlots);
  const partialSlots = asArray(gapData.partialSlots);
  const missingSlots = asArray(gapData.missingSlots);
  const coverageRate = computeCoverageRate(gapAnalysis);
  const templateData = asObject(template);
  const templateElements = [
    asObject(templateData.hookTemplate).label ? "Hook 方式" : null,
    asArray(templateData.segmentTemplates).length > 0 ? "Segment 结构" : null,
    asArray(templateData.materialSlots).length > 0 ? "Material Slots" : null,
    asArray(templateData.adaptationRules).length > 0 ? "Adaptation Rules" : null,
    asObject(templateData.ctaTemplate).presentation ? "CTA 方式" : null,
  ].filter(Boolean) as string[];

  return (
    <AppShell sidebar={<Sidebar />} header={<PageHeader minimal />}>
      <PageContainer breadcrumbs={["项目", "项目详情"]}>
        <div className="ac-project-page">
          {feedback ? (
            <div
              className={
                feedback.tone === "success"
                  ? "ac-project-page__feedback ac-project-page__feedback--success"
                  : "ac-project-page__feedback ac-project-page__feedback--error"
              }
            >
              {feedback.message}
            </div>
          ) : null}
          <div className="ac-project-page__hero">
            <div className="ac-project-page__hero-main">
              <div
                className="ac-project-page__cover"
                style={project?.coverUrl ? { backgroundImage: `url("${project.coverUrl}")` } : undefined}
              >
                <div className="ac-project-page__cover-badge">
                  <PlayCircleIcon size="16px" />
                </div>
              </div>

              <div className="ac-project-page__hero-copy">
                <div className="ac-project-page__hero-title-row">
                  <Typography.Title level="h1" className="ac-project-page__hero-title">
                    {project?.name ?? "未选择项目"}
                  </Typography.Title>
                  <Button variant="text" shape="square" icon={<EditIcon />} onClick={openEditPanel} />
                </div>

                <Typography.Paragraph className="ac-project-page__hero-desc">
                  {text(project?.description, "暂无项目描述")}
                </Typography.Paragraph>

                <div className="ac-project-page__hero-meta">
                  <StatusTag value={project?.status ?? "draft"} />
                  <span>创建时间：{formatDateTime(project?.createdAt)}</span>
                  <span>更新时间：{formatDateTime(project?.updatedAt)}</span>
                </div>
              </div>
            </div>

            <Space size={16} className="ac-project-page__hero-actions">
              <Button variant="outline" size="large" icon={<SettingIcon />} disabled>
                项目设置
              </Button>
              <Button
                theme="primary"
                size="large"
                icon={<PlayCircleIcon />}
                onClick={() => void navigateWithContext(nextRoute)}
              >
                继续工作
              </Button>
              <Button variant="outline" shape="square" size="large" icon={<MoreIcon />} disabled />
            </Space>
          </div>

          {isEditing ? (
            <SectionCard title="编辑项目信息" className="ac-project-edit-card">
              <div className="ac-project-edit-card__grid">
                <label className="ac-project-edit-card__field">
                  <span>项目名称</span>
                  <input
                    className="ac-project-edit-card__input"
                    value={editForm.name}
                    onChange={(event) => updateEditField("name", event.target.value)}
                    placeholder="请输入项目名称"
                    maxLength={80}
                  />
                </label>

                <label className="ac-project-edit-card__field">
                  <span>封面地址</span>
                  <input
                    className="ac-project-edit-card__input"
                    value={editForm.coverUrl}
                    onChange={(event) => updateEditField("coverUrl", event.target.value)}
                    placeholder="请输入封面图片 URL"
                  />
                </label>

                <label className="ac-project-edit-card__field ac-project-edit-card__field--full">
                  <span>项目描述</span>
                  <textarea
                    className="ac-project-edit-card__textarea"
                    value={editForm.description}
                    onChange={(event) => updateEditField("description", event.target.value)}
                    placeholder="请输入项目描述"
                    rows={4}
                    maxLength={300}
                  />
                </label>

                <label className="ac-project-edit-card__field ac-project-edit-card__field--full">
                  <span>标签</span>
                  <input
                    className="ac-project-edit-card__input"
                    value={editForm.tagsText}
                    onChange={(event) => updateEditField("tagsText", event.target.value)}
                    placeholder="使用英文逗号分隔多个标签"
                  />
                </label>
              </div>

              <div className="ac-project-edit-card__actions">
                <Button variant="outline" onClick={closeEditPanel} disabled={isSaving}>
                  取消
                </Button>
                <Button theme="primary" onClick={() => void saveProjectEdits()} loading={isSaving}>
                  保存修改
                </Button>
              </div>
            </SectionCard>
          ) : null}

          <div className="ac-project-page__layout">
            <div className="ac-project-page__main">
              <SectionCard title="项目进度" className="ac-project-progress-card">
                {loading ? (
                  <Skeleton rowCol={[{ width: "100%", height: "128px" }]} animation="gradient" />
                ) : (
                  <div className="ac-project-progress">
                    <div className="ac-project-progress__line" />
                    <div className="ac-project-progress__steps">
                      {stageItems.map((item) => (
                        <div key={item.key} className="ac-project-progress__step">
                          <div
                            className={
                              item.state === "done"
                                ? "ac-project-progress__node ac-project-progress__node--done"
                                : item.state === "current"
                                  ? "ac-project-progress__node ac-project-progress__node--current"
                                  : "ac-project-progress__node"
                            }
                          >
                            {item.state === "done" ? (
                              <CheckCircleFilledIcon size="16px" />
                            ) : (
                              item.index
                            )}
                          </div>
                          <div className="ac-project-progress__label">{item.title}</div>
                          <div className="ac-project-progress__hint">{item.subtitle}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </SectionCard>

              <div className="ac-project-page__flow-list">
                <SectionCard className="ac-project-flow-card">
                  <div className="ac-project-flow-card__grid">
                    <div className="ac-project-flow-card__summary">
                      <div className="ac-project-flow-card__icon ac-project-flow-card__icon--video">
                        <PlayCircleIcon size="18px" />
                      </div>
                      <div>
                        <div className="ac-project-flow-card__title-row">
                          <Typography.Title level="h4">参考视频</Typography.Title>
                          <StatusTag value={analysis ? "ready" : currentReference?.status ?? "draft"} />
                        </div>
                        <div className="ac-project-flow-card__primary">
                          {currentReference?.fileName ?? "暂无参考视频"}
                        </div>
                        <div className="ac-project-flow-card__meta">
                          时长 {formatDuration(currentReference?.durationMs)} · 大小 {fileSizeText(currentReference?.fileSize)} ·
                          上传于 {formatDateTime(currentReference?.createdAt)}
                        </div>
                      </div>
                    </div>

                    <div className="ac-project-flow-card__detail">
                      <div className="ac-project-flow-card__section-title">分析产出</div>
                      <ul className="ac-project-flow-card__check-list">
                        <li className={analysis ? undefined : "ac-project-flow-card__check-list-item--pending"}>
                          {analysis ? "转录文本已生成" : "转录文本未生成"}
                        </li>
                        <li className={analysis ? undefined : "ac-project-flow-card__check-list-item--pending"}>
                          {analysis ? "视频摘要已生成" : "视频摘要未生成"}
                        </li>
                        <li className={analysis ? undefined : "ac-project-flow-card__check-list-item--pending"}>
                          {analysis ? "分析结果已生成" : "分析结果未生成"}
                        </li>
                      </ul>
                    </div>

                    <div className="ac-project-flow-card__actions">
                      <div className="ac-project-flow-card__section-title">操作</div>
                      <div className="ac-project-flow-card__buttons">
                        <Button variant="outline" onClick={() => void navigateWithContext("/reference-analysis/video-analysis")}>
                          查看分析
                        </Button>
                        <Button variant="outline" disabled>
                          重新分析
                        </Button>
                      </div>
                    </div>
                  </div>
                </SectionCard>

                <SectionCard className="ac-project-flow-card">
                  <div className="ac-project-flow-card__grid">
                    <div className="ac-project-flow-card__summary">
                      <div className="ac-project-flow-card__icon ac-project-flow-card__icon--template">
                        <BrowseIcon size="18px" />
                      </div>
                      <div>
                        <div className="ac-project-flow-card__title-row">
                          <Typography.Title level="h4">结构模板</Typography.Title>
                          <StatusTag value={text(templateData.status, template ? "ready" : "draft")} />
                        </div>
                        <div className="ac-project-flow-card__primary">
                          {text(templateData.name, "暂无结构模板")}
                        </div>
                        <div className="ac-project-flow-card__meta">
                          生成于 {formatDateTime(templateData.updatedAt)}
                        </div>
                      </div>
                    </div>

                    <div className="ac-project-flow-card__detail">
                      <div className="ac-project-flow-card__section-title">模板要素</div>
                      <ul className="ac-project-flow-card__check-list ac-project-flow-card__check-list--two-col">
                        {templateElements.length > 0 ? (
                          templateElements.map((item) => <li key={item}>{item}</li>)
                        ) : (
                          <li className="ac-project-flow-card__check-list-item--pending">暂无模板要素</li>
                        )}
                      </ul>
                    </div>

                    <div className="ac-project-flow-card__actions">
                      <div className="ac-project-flow-card__section-title">操作</div>
                      <div className="ac-project-flow-card__buttons">
                        <Button variant="outline" onClick={() => void navigateWithContext("/reference-analysis/structure-template")}>
                          查看模板
                        </Button>
                        <Button variant="outline" disabled>
                          重新生成
                        </Button>
                      </div>
                    </div>
                  </div>
                </SectionCard>

                <SectionCard className="ac-project-flow-card">
                  <div className="ac-project-flow-card__grid">
                    <div className="ac-project-flow-card__summary">
                      <div className="ac-project-flow-card__icon ac-project-flow-card__icon--asset">
                        <BrowseIcon size="18px" />
                      </div>
                      <div>
                        <div className="ac-project-flow-card__title-row">
                          <Typography.Title level="h4">用户素材</Typography.Title>
                          <Tag theme="primary" variant="light">
                            {userAssets.length > 0 ? `已上传 ${userAssets.length}` : "暂无素材"}
                          </Tag>
                        </div>
                        <div className="ac-project-flow-card__primary">
                          {userAssets.length > 0 ? `${userAssets.length} 个素材文件` : "当前项目还没有用户素材"}
                        </div>
                        <div className="ac-project-flow-card__meta">
                          最新上传于 {formatDateTime(userAssets[0]?.createdAt || userAssets[0]?.updatedAt)}
                        </div>
                      </div>
                    </div>

                    <div className="ac-project-flow-card__detail">
                      <div className="ac-project-flow-card__section-title">素材理解</div>
                      <ul className="ac-project-flow-card__check-list">
                        <li className={userAssets.length > 0 ? undefined : "ac-project-flow-card__check-list-item--pending"}>
                          {userAssets.length > 0 ? `已识别 ${userAssets.length} 个素材能力` : "尚未识别素材能力"}
                        </li>
                        <li className={coverageRate !== "-" ? undefined : "ac-project-flow-card__check-list-item--pending"}>
                          {coverageRate !== "-" ? `平均覆盖率 ${coverageRate}` : "平均覆盖率待生成"}
                        </li>
                      </ul>
                    </div>

                    <div className="ac-project-flow-card__actions">
                      <div className="ac-project-flow-card__section-title">操作</div>
                      <div className="ac-project-flow-card__buttons">
                        <Button variant="outline" onClick={() => void navigateWithContext("/asset-library/asset-management")}>
                          查看素材
                        </Button>
                        <Button variant="outline" onClick={() => void navigateWithContext("/asset-library/asset-understanding")}>
                          查看理解
                        </Button>
                      </div>
                    </div>
                  </div>
                </SectionCard>

                <SectionCard className="ac-project-flow-card">
                  <div className="ac-project-flow-card__grid">
                    <div className="ac-project-flow-card__summary">
                      <div className="ac-project-flow-card__icon ac-project-flow-card__icon--gap">
                        <BrowseIcon size="18px" />
                      </div>
                      <div>
                        <div className="ac-project-flow-card__title-row">
                          <Typography.Title level="h4">缺口分析</Typography.Title>
                          <StatusTag value={text(gapData.status, gapAnalysis ? "ready" : "draft")} />
                        </div>
                        <div className="ac-project-flow-card__primary">
                          {gapAnalysis ? `最近更新于 ${formatDateTime(gapData.updatedAt)}` : "尚未生成缺口分析"}
                        </div>
                      </div>
                    </div>

                    <div className="ac-project-flow-card__detail">
                      <div className="ac-project-flow-card__section-title">分析结果</div>
                      <ul className="ac-project-flow-card__check-list">
                        <li className={coveredSlots.length > 0 ? undefined : "ac-project-flow-card__check-list-item--pending"}>
                          已覆盖 {coveredSlots.length} 个槽位
                        </li>
                        <li className={partialSlots.length > 0 ? "ac-project-flow-card__check-list-item--partial" : "ac-project-flow-card__check-list-item--pending"}>
                          部分覆盖 {partialSlots.length} 个槽位
                        </li>
                        <li className={missingSlots.length > 0 ? "ac-project-flow-card__check-list-item--danger" : "ac-project-flow-card__check-list-item--pending"}>
                          缺失 {missingSlots.length} 个槽位
                        </li>
                      </ul>
                    </div>

                    <div className="ac-project-flow-card__actions">
                      <div className="ac-project-flow-card__section-title">操作</div>
                      <div className="ac-project-flow-card__buttons">
                        <Button variant="outline" onClick={() => void navigateWithContext("/generation-center/gap-analysis")}>
                          查看详情
                        </Button>
                        <Button variant="outline" disabled>
                          重新分析
                        </Button>
                      </div>
                    </div>
                  </div>
                </SectionCard>

                <SectionCard className="ac-project-flow-card">
                  <div className="ac-project-flow-card__grid">
                    <div className="ac-project-flow-card__summary">
                      <div className="ac-project-flow-card__icon ac-project-flow-card__icon--generation">
                        <PlayCircleIcon size="18px" />
                      </div>
                      <div>
                        <div className="ac-project-flow-card__title-row">
                          <Typography.Title level="h4">版本生成</Typography.Title>
                          <Tag theme="primary" variant="light">
                            {generations.length > 0 ? `已生成 ${generations.length}` : "暂无版本"}
                          </Tag>
                        </div>
                        <div className="ac-project-flow-card__primary">
                          {generations.length > 0
                            ? `最近生成于 ${formatDateTime(asObject(generations[0]).updatedAt)}`
                            : "尚未生成版本方案"}
                        </div>
                      </div>
                    </div>

                    <div className="ac-project-flow-card__detail">
                      <div className="ac-project-flow-card__section-title">生成版本</div>
                      <div className="ac-project-flow-card__chips">
                        {latestVersionButtons.length > 0 ? (
                          latestVersionButtons.map((item) => (
                            <span key={item} className="ac-project-flow-card__chip">
                              {item}
                            </span>
                          ))
                        ) : (
                          <span className="ac-project-flow-card__chip">暂无版本</span>
                        )}
                      </div>
                    </div>

                    <div className="ac-project-flow-card__actions">
                      <div className="ac-project-flow-card__section-title">操作</div>
                      <div className="ac-project-flow-card__buttons">
                        <Button theme="primary" onClick={() => void navigateWithContext("/generation-center/version-generation")}>
                          查看版本
                        </Button>
                        <Button variant="outline" disabled>
                          生成新版本
                        </Button>
                      </div>
                    </div>
                  </div>
                </SectionCard>
              </div>
            </div>

            <div className="ac-project-page__side">
              <SectionCard title="项目信息" className="ac-project-side-card">
                <div className="ac-project-info">
                  <div className="ac-project-info__row">
                    <span>项目名称</span>
                    <strong>{project?.name ?? "-"}</strong>
                  </div>
                  <div className="ac-project-info__row ac-project-info__row--top">
                    <span>项目描述</span>
                    <p>{text(project?.description, "暂无项目描述")}</p>
                  </div>
                  <div className="ac-project-info__row">
                    <span>项目状态</span>
                    <StatusTag value={project?.status ?? "draft"} />
                  </div>
                  <div className="ac-project-info__row">
                    <span>创建时间</span>
                    <strong>{formatDateTime(project?.createdAt)}</strong>
                  </div>
                  <div className="ac-project-info__row">
                    <span>更新时间</span>
                    <strong>{formatDateTime(project?.updatedAt)}</strong>
                  </div>
                  <div className="ac-project-info__row ac-project-info__row--top">
                    <span>标签</span>
                    <div className="ac-project-info__tags">
                      {project?.tags && project.tags.length > 0 ? (
                        project.tags.map((tag) => (
                          <Tag key={tag} variant="light">
                            {tag}
                          </Tag>
                        ))
                      ) : (
                        <Tag variant="light">暂无标签</Tag>
                      )}
                    </div>
                  </div>

                  <Divider className="ac-project-info__divider" />

                  <div className="ac-project-info__metrics">
                    {projectMetrics.map((item) => (
                      <MetricCard
                        key={item.title}
                        title={item.title}
                        value={item.value}
                        desc={item.desc}
                        tone={item.tone}
                        className="ac-metric-card--compact"
                      />
                    ))}
                  </div>

                  <Button variant="outline" block onClick={openEditPanel}>
                    编辑信息
                  </Button>
                </div>
              </SectionCard>

              <SectionCard title="项目动态" className="ac-project-side-card">
                <div className="ac-project-timeline">
                  {activities.map((item, index) => (
                    <div key={item.id} className="ac-project-timeline__item">
                      <div className={`ac-project-timeline__icon ac-project-timeline__icon--${item.type.includes("generation") ? "generation" : item.type.includes("gap") ? "gap" : item.type.includes("reference") ? "reference" : item.type.includes("template") ? "template" : item.type.includes("asset") ? "asset" : "project"}`}>
                        {item.type === "generation_completed" || item.type === "reference_uploaded" ? (
                          <PlayCircleIcon size="14px" />
                        ) : item.type === "gap_analysis_completed" || item.type === "task_failed" ? (
                          <TimeIcon size="14px" />
                        ) : (
                          <CheckCircleFilledIcon size="14px" />
                        )}
                      </div>
                      {index < activities.length - 1 ? <div className="ac-project-timeline__line" /> : null}
                      <div className="ac-project-timeline__content">
                        <div className="ac-project-timeline__title">{item.title}</div>
                        <div className="ac-project-timeline__meta">{formatDateTime(item.meta)}</div>
                      </div>
                    </div>
                  ))}

                  {activities.length === 0 ? (
                    <div className="ac-project-timeline__empty">当前项目还没有可展示的动态记录</div>
                  ) : null}
                </div>

                <Button variant="outline" block icon={<ChevronRightIcon />} disabled>
                  查看全部动态
                </Button>
              </SectionCard>
            </div>
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
