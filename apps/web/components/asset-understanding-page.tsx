"use client";

import { useEffect, useMemo, useState } from "react";
import { Button, Input, Select, Skeleton, Space, Typography } from "tdesign-react";
import {
  CollectionIcon,
  FileIcon,
  ImageIcon,
  PlayCircleIcon,
  RefreshIcon,
  SearchIcon,
} from "tdesign-icons-react";
import { AppShell } from "@/components/ui/app-shell";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { SectionCard } from "@/components/ui/section-card";
import { Sidebar } from "@/components/ui/sidebar";

type PlainObject = Record<string, unknown>;

type DashboardContext = {
  projectId?: string | null;
};

type ProjectRecord = {
  id: string;
  name: string;
};

type UserAssetRecord = {
  id: string;
  fileName: string;
  assetType?: string;
  preprocessStatus?: string;
  durationMs?: number | null;
  fileSize?: string | number;
  createdAt?: string;
  updatedAt?: string;
};

type AssetUnderstandingRecord = {
  assetId: string;
  status?: string;
  summary?: string;
  detectedCapabilities?: string[];
  usableSlotTypes?: string[];
  limitations?: string[];
  createdAt?: string;
  updatedAt?: string;
};

type AssetRow = {
  id: string;
  fileName: string;
  assetType: "video" | "image" | "audio" | "other";
  durationText: string;
  fileSizeText: string;
  uploadedAt: string;
  summary: string;
  capabilities: string[];
  scenes: string[];
  thumbnailUrl: string | null;
  understandingState: "ready" | "waiting" | "processing" | "failed";
  understandingLabel: string;
};

function asObject(value: unknown): PlainObject {
  return value && typeof value === "object" ? (value as PlainObject) : {};
}

function text(value: unknown, fallback = "-") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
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

  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`;
}

function formatDuration(ms?: number | null) {
  if (!ms || ms <= 0) return "-";
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function fileSizeText(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    if (value >= 1024 * 1024 * 1024) return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
    if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
    if (value >= 1024) return `${Math.round(value / 1024)} KB`;
    return `${value} B`;
  }

  if (typeof value === "string" && value.trim()) return value;
  return "-";
}

function normalizeAssetType(value: unknown): AssetRow["assetType"] {
  const raw = text(value, "other").toLowerCase();
  if (raw === "video" || raw === "image" || raw === "audio") return raw;
  return "other";
}

function isMostlyEnglish(value: string) {
  if (!value.trim()) return false;
  const asciiLetters = (value.match(/[A-Za-z]/g) ?? []).length;
  return asciiLetters / value.length > 0.25;
}

function toKey(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[()]/g, "")
    .replace(/[\s/-]+/g, "_");
}

const LABEL_MAP: Record<string, string> = {
  product_display: "产品展示",
  product_demo: "产品展示",
  usage_demo: "使用演示",
  use_demo: "使用演示",
  result_proof: "效果证明",
  before_after: "对比效果",
  comparison_effect: "对比效果",
  comparison: "对比效果",
  cta_support: "CTA 支持",
  cta_prompt: "CTA 引导",
  cta: "CTA",
  user_testimonial: "用户证言",
  testimonial: "用户证言",
  trust_building: "信任背书",
  trust_signal: "信任背书",
  professional_explanation: "专业讲解",
  ingredient_analysis: "成分讲解",
  scene_building: "氛围营造",
  atmosphere_building: "氛围营造",
  cover_material: "封面素材",
  scene_material: "场景素材",
  visual_hook: "视觉 Hook",
  opening_hook: "开场 Hook",
  hook: "Hook",
  pain_point: "痛点引入",
  painpoint: "痛点引入",
  benefit: "利益点强化",
  benefit_display: "利益点强化",
  lifestyle: "生活方式展示",
  packshot: "产品特写",
};

const LOCALIZED_LABEL_MAP: Record<string, string> = {
  product_display: "产品展示",
  product_demo: "产品展示",
  product_show: "产品展示",
  usage_demo: "使用演示",
  use_demo: "使用演示",
  demo_explanation: "讲解演示",
  result_proof: "效果证明",
  before_after: "对比效果",
  comparison_effect: "对比效果",
  comparison: "对比效果",
  cta_support: "CTA 支持",
  cta_prompt: "CTA 引导",
  cta: "CTA",
  user_testimonial: "用户证言",
  testimonial: "用户证言",
  trust_building: "信任背书",
  trust_signal: "信任背书",
  professional_explanation: "专业讲解",
  ingredient_analysis: "成分讲解",
  scene_building: "氛围营造",
  atmosphere_building: "氛围营造",
  cover_material: "封面素材",
  scene_material: "场景素材",
  visual_hook: "视觉 Hook",
  opening_hook: "开场 Hook",
  hook: "Hook",
  pain_point: "痛点引入",
  painpoint: "痛点引入",
  benefit: "利益点强化",
  benefit_display: "利益点强化",
  lifestyle: "生活方式展示",
  packshot: "产品特写",
};

function localizeLabel(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return LOCALIZED_LABEL_MAP[toKey(trimmed)] ?? LABEL_MAP[toKey(trimmed)] ?? trimmed;
}

function localizeList(values: string[] | undefined) {
  return (values ?? []).filter(Boolean).map(localizeLabel);
}

function buildChineseSummary(rawSummary: string | undefined, capabilities: string[], scenes: string[]) {
  const summary = text(rawSummary, "");
  if (summary && !isMostlyEnglish(summary)) {
    return summary;
  }

  if (capabilities.length || scenes.length) {
    const capabilityText = capabilities.length ? capabilities.join("、") : "暂无明确能力标签";
    const sceneText = scenes.length ? scenes.join("、") : "暂无明确使用场景";
    return `该素材已完成理解，可识别为${capabilityText}，当前更适合用于${sceneText}。`;
  }

  if (summary) {
    return "该素材已完成理解，但当前原始摘要主要为英文，建议后续重新识别以生成更完整的中文摘要。";
  }

  return "暂无理解摘要";
}

function buildChineseSummaryV2(
  rawSummary: string | undefined,
  capabilities: string[],
  scenes: string[],
) {
  const summary = text(rawSummary, "");
  if (summary && !isMostlyEnglish(summary)) {
    return summary;
  }

  if (capabilities.length || scenes.length) {
    const capabilityText = capabilities.length ? capabilities.join("、") : "暂无明确能力标签";
    const sceneText = scenes.length ? scenes.join("、") : "暂无明确使用场景";
    return `该素材已完成理解，可识别为${capabilityText}，当前更适合用于${sceneText}。`;
  }

  if (summary) {
    return "该素材已完成理解，但当前原始摘要仍以英文为主，建议重新识别以生成更完整的中文摘要。";
  }

  return "暂无理解摘要";
}

function getUnderstandingState(
  asset: UserAssetRecord,
  understanding: AssetUnderstandingRecord | null,
): Pick<AssetRow, "understandingState" | "understandingLabel"> {
  if (understanding?.status === "ready") return { understandingState: "ready", understandingLabel: "已理解" };
  if (understanding?.status === "failed") return { understandingState: "failed", understandingLabel: "理解失败" };
  if (understanding?.status === "processing" || understanding?.status === "pending") {
    return { understandingState: "processing", understandingLabel: "理解中" };
  }
  if (asset.preprocessStatus === "ready") return { understandingState: "waiting", understandingLabel: "待理解" };
  if (asset.preprocessStatus === "failed") return { understandingState: "failed", understandingLabel: "预处理失败" };
  if (asset.preprocessStatus === "processing" || asset.preprocessStatus === "pending") {
    return { understandingState: "processing", understandingLabel: "预处理中" };
  }
  return { understandingState: "waiting", understandingLabel: "待预处理" };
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

function buildAssetRow(
  projectId: string,
  asset: UserAssetRecord,
  understanding: AssetUnderstandingRecord | null,
): AssetRow {
  const assetType = normalizeAssetType(asset.assetType);
  const capabilities = localizeList(understanding?.detectedCapabilities);
  const scenes = localizeList(understanding?.usableSlotTypes);
  const state = getUnderstandingState(asset, understanding);

  return {
    id: asset.id,
    fileName: asset.fileName,
    assetType,
    durationText: assetType === "video" ? formatDuration(asset.durationMs) : "-",
    fileSizeText: fileSizeText(asset.fileSize),
    uploadedAt: formatDateTime(asset.createdAt),
    summary: buildChineseSummaryV2(understanding?.summary, capabilities, scenes),
    capabilities,
    scenes,
    thumbnailUrl: projectId ? `/api/projects/${projectId}/assets/${asset.id}/preview` : null,
    understandingState: state.understandingState,
    understandingLabel: state.understandingLabel,
  };
}

export function AssetUnderstandingPage() {
  const [currentProjectId, setCurrentProjectId] = useState("");
  const [assets, setAssets] = useState<UserAssetRecord[]>([]);
  const [understandings, setUnderstandings] = useState<Record<string, AssetUnderstandingRecord | null>>({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<"batch" | string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"all" | "video" | "image" | "audio">("all");
  const [capabilityFilter, setCapabilityFilter] = useState("");
  const [sceneFilter, setSceneFilter] = useState("");

  const assetRows = useMemo(
    () => assets.map((asset) => buildAssetRow(currentProjectId, asset, understandings[asset.id] ?? null)),
    [assets, currentProjectId, understandings],
  );

  const filteredRows = useMemo(() => {
    return assetRows.filter((row) => {
      if (tab !== "all" && row.assetType !== tab) return false;
      if (capabilityFilter && !row.capabilities.includes(capabilityFilter)) return false;
      if (sceneFilter && !row.scenes.includes(sceneFilter)) return false;
      if (search) {
        const haystack = `${row.fileName} ${row.summary} ${row.capabilities.join(" ")} ${row.scenes.join(" ")}`.toLowerCase();
        if (!haystack.includes(search.toLowerCase())) return false;
      }
      return true;
    });
  }, [assetRows, capabilityFilter, sceneFilter, search, tab]);

  const capabilityOptions = useMemo(
    () =>
      [...new Set(assetRows.flatMap((item) => item.capabilities))]
        .filter(Boolean)
        .slice(0, 12)
        .map((item) => ({ label: item, value: item })),
    [assetRows],
  );

  const sceneOptions = useMemo(
    () =>
      [...new Set(assetRows.flatMap((item) => item.scenes))]
        .filter(Boolean)
        .slice(0, 12)
        .map((item) => ({ label: item, value: item })),
    [assetRows],
  );

  const tabCounts = useMemo(
    () => ({
      all: assetRows.length,
      video: assetRows.filter((item) => item.assetType === "video").length,
      image: assetRows.filter((item) => item.assetType === "image").length,
      audio: assetRows.filter((item) => item.assetType === "audio").length,
    }),
    [assetRows],
  );

  async function persistContext(projectId: string) {
    try {
      await requestJson("/api/dashboard/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: projectId || null }),
      });
    } catch {
      // ignore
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
        setAssets([]);
        setUnderstandings({});
        return;
      }

      const assetsPayload = await requestJson<{ data?: { userAssets?: UserAssetRecord[] } }>(
        `/api/projects/${nextProjectId}/assets`,
      );

      const nextAssets = assetsPayload.data?.userAssets ?? [];
      const understandingEntries = await Promise.all(
        nextAssets.map(async (asset) => {
          const payload = await requestOptional<{ data?: { assetUnderstanding?: AssetUnderstandingRecord } }>(
            `/api/projects/${nextProjectId}/assets/${asset.id}/understanding`,
          );
          return [asset.id, payload?.data?.assetUnderstanding ?? null] as const;
        }),
      );

      setCurrentProjectId(nextProjectId);
      setAssets(nextAssets);
      setUnderstandings(Object.fromEntries(understandingEntries));
      await persistContext(nextProjectId);
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "素材理解数据加载失败",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadWorkspace();
  }, []);

  async function handleBatchReunderstand() {
    if (!currentProjectId) {
      setFeedback({ tone: "error", message: "当前没有可用项目。" });
      return;
    }

    const candidates = assets.filter((asset) => asset.preprocessStatus === "ready");
    if (!candidates.length) {
      setFeedback({ tone: "error", message: "当前没有可重新识别的素材。" });
      return;
    }

    setSubmitting("batch");
    setFeedback(null);

    try {
      await Promise.all(
        candidates.map((asset) =>
          requestJson(`/api/projects/${currentProjectId}/assets/${asset.id}/understanding`, { method: "POST" }),
        ),
      );
      setFeedback({ tone: "success", message: `已发起 ${candidates.length} 个素材的重新识别。` });
      await loadWorkspace();
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "批量重新识别失败",
      });
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <AppShell sidebar={<Sidebar />} header={<PageHeader minimal />}>
      <PageContainer breadcrumbs={["素材库", "素材理解"]}>
        <div className="ac-understanding-page">
          {feedback ? (
            <div className={`ac-understanding-page__feedback ac-understanding-page__feedback--${feedback.tone}`}>
              {feedback.message}
            </div>
          ) : null}

          <div className="ac-understanding-page__hero">
            <div>
              <div className="ac-understanding-page__hero-title-row">
                <Typography.Title level="h1" className="ac-understanding-page__hero-title">
                  素材理解
                </Typography.Title>
                <span className="ac-understanding-page__hero-count">{assetRows.length}</span>
              </div>
              <Typography.Paragraph className="ac-understanding-page__hero-subtitle">
                AI 识别每个素材的真实内容和能力，用于判断其在结构模板中的适用性。
              </Typography.Paragraph>
            </div>

            <Space size={14}>
              <Button
                variant="outline"
                size="large"
                icon={<RefreshIcon />}
                loading={submitting === "batch"}
                disabled={!assets.length}
                onClick={() => {
                  void handleBatchReunderstand();
                }}
              >
                批量重新识别
              </Button>
            </Space>
          </div>

          <div className="ac-understanding-page__layout">
            <div className="ac-understanding-page__main">
              <SectionCard className="ac-understanding-card">
                <div className="ac-understanding-toolbar">
                  <div className="ac-understanding-tabs">
                    <button
                      type="button"
                      className={tab === "all" ? "ac-understanding-tab ac-understanding-tab--active" : "ac-understanding-tab"}
                      onClick={() => setTab("all")}
                    >
                      <CollectionIcon size="14px" />
                      <span>全部素材</span>
                      <strong>{tabCounts.all}</strong>
                    </button>
                    <button
                      type="button"
                      className={tab === "video" ? "ac-understanding-tab ac-understanding-tab--active" : "ac-understanding-tab"}
                      onClick={() => setTab("video")}
                    >
                      <PlayCircleIcon size="14px" />
                      <span>视频</span>
                      <strong>{tabCounts.video}</strong>
                    </button>
                    <button
                      type="button"
                      className={tab === "image" ? "ac-understanding-tab ac-understanding-tab--active" : "ac-understanding-tab"}
                      onClick={() => setTab("image")}
                    >
                      <ImageIcon size="14px" />
                      <span>图片</span>
                      <strong>{tabCounts.image}</strong>
                    </button>
                    <button
                      type="button"
                      className={tab === "audio" ? "ac-understanding-tab ac-understanding-tab--active" : "ac-understanding-tab"}
                      onClick={() => setTab("audio")}
                    >
                      <FileIcon size="14px" />
                      <span>音频</span>
                      <strong>{tabCounts.audio}</strong>
                    </button>
                  </div>

                  <div className="ac-understanding-filters">
                    <Input
                      value={search}
                      onChange={(value) => setSearch(String(value))}
                      prefixIcon={<SearchIcon />}
                      placeholder="搜索素材名称、理解摘要或能力标签..."
                      className="ac-understanding-search"
                    />
                    <Select
                      value={capabilityFilter}
                      onChange={(value) => setCapabilityFilter(String(value))}
                      options={[{ label: "能力标签", value: "" }, ...capabilityOptions]}
                      clearable={false}
                    />
                    <Select
                      value={sceneFilter}
                      onChange={(value) => setSceneFilter(String(value))}
                      options={[{ label: "使用场景", value: "" }, ...sceneOptions]}
                      clearable={false}
                    />
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearch("");
                        setCapabilityFilter("");
                        setSceneFilter("");
                      }}
                    >
                      重置
                    </Button>
                  </div>
                </div>

                <div className="ac-understanding-table">
                  <div className="ac-understanding-table__head">
                    <span className="ac-understanding-table__checkbox" />
                    <span>素材信息</span>
                    <span>内容理解</span>
                    <span>能力标签</span>
                    <span>使用场景</span>
                  </div>

                  {loading ? (
                    <div className="ac-understanding-table__loading">
                      <Skeleton rowCol={[{ width: "100%", height: "420px" }]} animation="gradient" />
                    </div>
                  ) : filteredRows.length ? (
                    filteredRows.map((row) => (
                      <div key={row.id} className="ac-understanding-table__row">
                        <span className="ac-understanding-table__checkbox" />
                        <div className="ac-understanding-table__asset">
                          <div
                            className={`ac-understanding-thumb${row.thumbnailUrl ? "" : " ac-understanding-thumb--empty"}`}
                            style={row.thumbnailUrl ? { backgroundImage: `url("${row.thumbnailUrl}")` } : undefined}
                          >
                            {row.durationText !== "-" ? (
                              <span className="ac-understanding-thumb__duration">{row.durationText}</span>
                            ) : null}
                          </div>
                          <div className="ac-understanding-table__asset-meta">
                            <div className="ac-understanding-table__asset-name">{row.fileName}</div>
                            <div className="ac-understanding-table__asset-sub">上传于 {row.uploadedAt}</div>
                            <div className="ac-understanding-table__asset-size">{row.fileSizeText}</div>
                          </div>
                        </div>

                        <div className="ac-understanding-summary">
                          <p>{row.summary}</p>
                        </div>

                        <div className="ac-understanding-tags">
                          {row.capabilities.length ? (
                            row.capabilities.map((tag, index) => (
                              <span key={`${row.id}-${tag}`} className={`ac-understanding-tag ac-understanding-tag--tone-${index % 6}`}>
                                {tag}
                              </span>
                            ))
                          ) : (
                            <span className="ac-understanding-tag ac-understanding-tag--empty">暂无能力标签</span>
                          )}
                        </div>

                        <div className="ac-understanding-scenes">
                          {row.scenes.length ? row.scenes.join(" / ") : "暂无使用场景"}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="ac-understanding-table__empty">当前没有符合筛选条件的真实理解结果。</div>
                  )}
                </div>

                <div className="ac-understanding-footer">
                  <span>共 {filteredRows.length} 条</span>
                </div>
              </SectionCard>
            </div>
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
