"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Col, Input, Row, Select, Typography } from "tdesign-react";
import {
  AddIcon,
  AppIcon,
  CheckCircleFilledIcon,
  ChevronRightIcon,
  ErrorCircleFilledIcon,
  FileIcon,
  LayersIcon,
  TimeIcon,
  VideoIcon,
} from "tdesign-icons-react";
import { AppShell } from "@/components/ui/app-shell";
import { MetricCard } from "@/components/ui/metric-card";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { SectionCard } from "@/components/ui/section-card";
import { Sidebar } from "@/components/ui/sidebar";
import { StatusTag } from "@/components/ui/status-tag";
import { VideoThumb } from "@/components/ui/video-thumb";

type PlainObject = Record<string, unknown>;

type WorkspaceDashboardProps = {
  defaultProjectId?: string;
  defaultReferenceVideoId?: string;
};

type ProjectRecord = {
  id: string;
  name: string;
  status?: string;
  updatedAt?: string;
};

type ReferenceVideoRecord = {
  id: string;
  fileName: string;
  status?: string;
  updatedAt?: string;
};

type GenerationRecord = {
  id: string;
  title: string;
  versionType?: string;
  generationStrategy?: string;
  status?: string;
  statusLabel?: string;
  durationLabel?: string | null;
  thumbnailUrl?: string | null;
  evaluationSummary?: string | null;
  updatedAt?: string;
  targetRoute?: string;
};

type TodoRecord = {
  id: string;
  type: string;
  level: "danger" | "warning" | "primary";
  text: string;
  count: number;
  targetRoute: string;
  relatedEntity?: {
    projectId?: string | null;
    referenceVideoId?: string | null;
    generationVersionId?: string | null;
  };
};

type ProgressRow = {
  id: string;
  name: string;
  percent: number;
  stage: number;
  status?: string;
  updatedAt?: string;
};

type DashboardOverview = {
  projects: ProjectRecord[];
  context: {
    projectId: string | null;
    referenceVideoId: string | null;
    generationVersionId: string | null;
  };
  activeProject: ProjectRecord | null;
  activeReferenceVideo: ReferenceVideoRecord | null;
  activeGenerationVersion: {
    id: string;
    versionType?: string;
  } | null;
  metrics: {
    projectCount: number;
    referenceVideoCount: number;
    assetCount: number;
    generationVersionCount: number;
  };
  workflow: {
    currentStage: string;
    currentStageLabel: string;
    completedStages: number;
    progressPercent: number;
    updatedAt: string | null;
  };
  progressRows: ProgressRow[];
  todos: TodoRecord[];
  recentGenerationVersions: GenerationRecord[];
  nextRecommendedAction: {
    actionKey: string;
    title: string;
    description: string;
    targetRoute: string;
  };
};

type FeedbackState = {
  theme: "success" | "warning" | "error" | "info";
  message: string;
} | null;

function asObject(value: unknown): PlainObject {
  return value && typeof value === "object" ? (value as PlainObject) : {};
}

function text(value: unknown, fallback = "-") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function shorten(value: unknown, max = 48) {
  const raw = text(value, "");
  if (!raw) return "-";
  return raw.length > max ? `${raw.slice(0, max)}...` : raw;
}

function formatDateTimeMinute(value: unknown) {
  if (typeof value !== "string" || !value) {
    return "-";
  }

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

const STAGE_LABELS = ["参考", "分析", "模板", "缺口", "生成", "评估", "时间线"];

export function WorkspaceDashboard({
  defaultProjectId,
  defaultReferenceVideoId,
}: WorkspaceDashboardProps) {
  const router = useRouter();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [currentProjectId, setCurrentProjectId] = useState(defaultProjectId ?? "");
  const [projectNameInput, setProjectNameInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const activeProject = overview?.activeProject ?? null;
  const activeReference = overview?.activeReferenceVideo ?? null;

  const metricCards = useMemo(
    () => [
      {
        title: "项目总数",
        value: overview?.metrics.projectCount ?? 0,
        desc: "当前工作台",
        icon: <AppIcon size="34px" />,
        tone: "blue" as const,
      },
      {
        title: "参考视频",
        value: overview?.metrics.referenceVideoCount ?? 0,
        desc: "当前项目",
        icon: <VideoIcon size="34px" />,
        tone: "purple" as const,
      },
      {
        title: "素材数量",
        value: overview?.metrics.assetCount ?? 0,
        desc: "当前项目",
        icon: <LayersIcon size="34px" />,
        tone: "green" as const,
      },
      {
        title: "生成版本",
        value: overview?.metrics.generationVersionCount ?? 0,
        desc: "当前项目",
        icon: <FileIcon size="34px" />,
        tone: "orange" as const,
      },
    ],
    [overview],
  );

  async function refreshDashboard(options?: {
    projectId?: string | null;
    referenceVideoId?: string | null;
    generationVersionId?: string | null;
  }) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      const projectId = options?.projectId ?? currentProjectId ?? undefined;
      const referenceVideoId = options?.referenceVideoId ?? defaultReferenceVideoId ?? undefined;
      const generationVersionId = options?.generationVersionId ?? undefined;

      if (projectId) params.set("projectId", projectId);
      if (referenceVideoId) params.set("referenceVideoId", referenceVideoId);
      if (generationVersionId) params.set("generationVersionId", generationVersionId);

      const payload = await requestJson<{ data?: DashboardOverview }>(
        `/api/dashboard/overview${params.toString() ? `?${params.toString()}` : ""}`,
      );

      const nextOverview = payload.data ?? null;
      setOverview(nextOverview);
      setCurrentProjectId(nextOverview?.context.projectId ?? "");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshDashboard({
      projectId: defaultProjectId,
      referenceVideoId: defaultReferenceVideoId,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function persistDashboardContext(input: {
    projectId?: string | null;
    referenceVideoId?: string | null;
    generationVersionId?: string | null;
  }) {
    await requestJson<{ data?: { context?: DashboardOverview["context"] } }>(
      "/api/dashboard/context",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
  }

  async function updateContextAndRefresh(input: {
    projectId?: string | null;
    referenceVideoId?: string | null;
    generationVersionId?: string | null;
  }) {
    await refreshDashboard(input);

    try {
      await persistDashboardContext(input);
    } catch {
      // Keep the page usable even if context persistence fails.
    }
  }

  async function withAction(actionKey: string, runner: () => Promise<void>) {
    setSubmitting(actionKey);
    setFeedback(null);
    try {
      await runner();
    } catch (error) {
      setFeedback({
        theme: "error",
        message: error instanceof Error ? error.message : "操作失败",
      });
    } finally {
      setSubmitting(null);
    }
  }

  async function createProject() {
    const name = projectNameInput.trim();
    if (!name) {
      setFeedback({
        theme: "warning",
        message: "请先输入项目名称",
      });
      return;
    }

    await withAction("create-project", async () => {
      const payload = await requestJson<{ data?: { project?: ProjectRecord } }>("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });

      const nextProjectId = payload.data?.project?.id ?? null;
      if (!nextProjectId) {
        throw new Error("项目创建成功，但未返回项目 ID");
      }

      setProjectNameInput("");

      await updateContextAndRefresh({
        projectId: nextProjectId,
        referenceVideoId: null,
        generationVersionId: null,
      });

      setFeedback({
        theme: "success",
        message: "项目已创建",
      });
    });
  }

  async function navigateWithContext(input: {
    route: string;
    projectId?: string | null;
    referenceVideoId?: string | null;
    generationVersionId?: string | null;
  }) {
    try {
      await persistDashboardContext({
        projectId: input.projectId ?? overview?.context.projectId ?? null,
        referenceVideoId:
          input.referenceVideoId ?? overview?.context.referenceVideoId ?? null,
        generationVersionId:
          input.generationVersionId ?? overview?.context.generationVersionId ?? null,
      });
    } catch {
      // Navigation should still continue even if context persistence fails.
    }

    router.push(input.route);
  }

  return (
    <AppShell sidebar={<Sidebar />} header={<PageHeader minimal />}>
      <PageContainer breadcrumbs={["概览", "Dashboard"]}>
        {feedback ? (
          <div className="ac-dashboard-feedback">
            <Alert theme={feedback.theme} message={feedback.message} close />
          </div>
        ) : null}

        <div className="ac-dashboard-topbar">
          <div className="ac-dashboard-hero">
            <Typography.Title level="h1" className="ac-dashboard-hero__title">
              工作台概览
            </Typography.Title>
            <Typography.Paragraph className="ac-dashboard-hero__subtitle">
              欢迎使用 AttentionCut AI 短视频结构迁移工作台
            </Typography.Paragraph>
          </div>

          <div className="ac-dashboard-controls">
            <Select
              value={currentProjectId}
              onChange={(value) => {
                const nextProjectId = String(value);
                setCurrentProjectId(nextProjectId);
                void updateContextAndRefresh({
                  projectId: nextProjectId,
                  referenceVideoId: null,
                  generationVersionId: null,
                });
              }}
              options={(overview?.projects ?? []).map((item) => ({
                label: item.name,
                value: item.id,
              }))}
              placeholder="全部项目"
              clearable={false}
              style={{ width: 184 }}
            />
            <Input
              value={projectNameInput}
              onChange={(value) => setProjectNameInput(String(value))}
              placeholder="输入项目名称"
              style={{ width: 184 }}
            />
            <Button
              theme="primary"
              size="large"
              icon={<AddIcon />}
              loading={submitting === "create-project"}
              onClick={() => void createProject()}
            >
              新建项目
            </Button>
          </div>
        </div>

        <div className="ac-dashboard-section ac-dashboard-section--metrics">
          <Row gutter={[20, 0]} className="ac-dashboard-metrics">
            {metricCards.map((item) => (
              <Col key={item.title} xs={12} xl={3}>
                <MetricCard
                  title={item.title}
                  value={item.value}
                  desc={item.desc}
                  icon={item.icon}
                  tone={item.tone}
                />
              </Col>
            ))}
          </Row>
        </div>

        <div className="ac-dashboard-section ac-dashboard-section--progress">
          <Row gutter={[20, 0]} className="ac-panel-row ac-panel-row--progress">
            <Col span={12}>
              <SectionCard title="项目进度概览" className="ac-progress-card">
                <div className="ac-progress-card__head">
                  <span className="ac-progress-card__head-name">项目名称</span>
                  <span className="ac-progress-card__head-bar">进度</span>
                  <div className="ac-progress-card__head-stages">
                    {STAGE_LABELS.map((label) => (
                      <span key={label} className="ac-progress-card__head-stage-label">
                        {label}
                      </span>
                    ))}
                  </div>
                  <span className="ac-progress-card__head-time">更新时间</span>
                </div>

                <div className="ac-progress-list">
                  {(overview?.progressRows ?? []).map((row) => (
                    <div key={row.id} className="ac-progress-row">
                      <div className="ac-progress-row__name">{row.name}</div>
                      <div className="ac-progress-row__bar">
                        <div className="ac-progress-row__bar-track">
                          <div
                            className="ac-progress-row__bar-fill"
                            style={{ width: `${row.percent}%` }}
                          />
                        </div>
                        <span className="ac-progress-row__percent">{row.percent}%</span>
                      </div>
                      <div className="ac-progress-row__stages">
                        {STAGE_LABELS.map((label, index) => {
                          const isDone = index < row.stage;
                          const isCurrent = index === row.stage;
                          return (
                            <div key={`${row.id}-${label}`} className="ac-stage-slot">
                              <div
                                className={
                                  isDone
                                    ? "ac-stage-node ac-stage-node--done"
                                    : isCurrent
                                      ? "ac-stage-node ac-stage-node--current"
                                      : "ac-stage-node"
                                }
                              >
                                {isDone ? <CheckCircleFilledIcon size="14px" /> : index + 1}
                              </div>
                              {index < STAGE_LABELS.length - 1 ? (
                                <div
                                  className={
                                    index < row.stage
                                      ? "ac-stage-node__line ac-stage-node__line--done"
                                      : "ac-stage-node__line"
                                  }
                                />
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                      <div className="ac-progress-row__time">
                        {formatDateTimeMinute(row.updatedAt)}
                      </div>
                    </div>
                  ))}
                </div>
              </SectionCard>
            </Col>
          </Row>
        </div>

        <div className="ac-dashboard-section ac-dashboard-section--bottom">
          <Row gutter={[20, 0]} className="ac-panel-row ac-panel-row--bottom">
            <Col xs={12} xl={4}>
              <SectionCard title="待处理事项" className="ac-todo-card">
                <div className="ac-todo-list">
                  {(overview?.todos ?? []).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="ac-todo-item"
                      onClick={() =>
                        void navigateWithContext({
                          route: item.targetRoute,
                          projectId: item.relatedEntity?.projectId ?? overview?.context.projectId,
                          referenceVideoId:
                            item.relatedEntity?.referenceVideoId ?? overview?.context.referenceVideoId,
                          generationVersionId:
                            item.relatedEntity?.generationVersionId ?? overview?.context.generationVersionId,
                        })
                      }
                    >
                      <div className="ac-todo-item__left">
                        <div
                          className={
                            item.level === "danger"
                              ? "ac-todo-item__badge ac-todo-item__badge--danger"
                              : item.level === "warning"
                                ? "ac-todo-item__badge ac-todo-item__badge--warning"
                                : "ac-todo-item__badge ac-todo-item__badge--primary"
                          }
                        >
                          {item.level === "danger" ? (
                            <ErrorCircleFilledIcon size="14px" />
                          ) : item.level === "warning" ? (
                            <TimeIcon size="14px" />
                          ) : (
                            <CheckCircleFilledIcon size="14px" />
                          )}
                        </div>
                        <span>{item.text}</span>
                      </div>
                      <div className="ac-todo-item__count">{item.count}</div>
                    </button>
                  ))}
                </div>
                {(overview?.todos.length ?? 0) === 0 ? (
                  <Alert theme="success" message="当前没有待处理事项，主流程状态良好。" />
                ) : null}
              </SectionCard>
            </Col>

            <Col xs={12} xl={8}>
              <SectionCard
                title="最近生成版本"
                className="ac-recent-card"
                actions={
                  <Button
                    variant="text"
                    theme="primary"
                    icon={<ChevronRightIcon />}
                    onClick={() =>
                      void navigateWithContext({
                        route: "/generation-center/version-generation",
                      })
                    }
                  >
                    全部
                  </Button>
                }
              >
                <div className="ac-recent-list">
                  {(overview?.recentGenerationVersions ?? []).map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      className="ac-recent-item"
                      onClick={() =>
                        void navigateWithContext({
                          route: item.targetRoute ?? "/generation-center/version-generation",
                          generationVersionId: item.id,
                        })
                      }
                    >
                      <VideoThumb
                        title={item.title}
                        subtitle={shorten(item.evaluationSummary, 20)}
                        duration={item.durationLabel ?? undefined}
                        status={item.status ?? null}
                        coverUrl={item.thumbnailUrl ?? null}
                        dateText={formatDateTimeMinute(item.updatedAt)}
                        coverTone={(item.thumbnailUrl
                          ? ["warm", "dark", "blue"][index % 3] ?? "warm"
                          : "neutral") as "warm" | "dark" | "blue" | "neutral"}
                      />
                    </button>
                  ))}
                </div>
                {(overview?.recentGenerationVersions.length ?? 0) === 0 ? (
                  <Alert
                    theme="info"
                    message="当前项目还没有生成版本，建议先完成缺口分析并进入版本生成。"
                  />
                ) : null}
              </SectionCard>
            </Col>
          </Row>
        </div>

        <div className="ac-dashboard-status">
          <StatusTag value={activeProject?.status ?? null} />
          {activeReference ? <StatusTag value={activeReference.status ?? null} /> : null}
        </div>

        {loading ? (
          <div className="ac-dashboard-feedback">
            <Alert theme="info" message="正在同步首页工作台数据..." />
          </div>
        ) : null}
      </PageContainer>
    </AppShell>
  );
}
