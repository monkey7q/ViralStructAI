"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Select, Skeleton, Space, Typography } from "tdesign-react";
import {
  CheckCircleFilledIcon,
  CollectionIcon,
  FileIcon,
  ImageIcon,
  PlayCircleIcon,
  SearchIcon,
  UploadIcon,
} from "tdesign-icons-react";
import { AppShell } from "@/components/ui/app-shell";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { SectionCard } from "@/components/ui/section-card";
import { Sidebar } from "@/components/ui/sidebar";

type PlainObject = Record<string, unknown>;

type ProjectRecord = {
  id: string;
  name: string;
};

type DashboardContext = {
  projectId?: string | null;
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
  primaryTag: string;
  secondaryTag: string;
  understandingStatus: string;
  understandingDate: string;
  understandingState: "ready" | "waiting" | "processing" | "failed";
  coverage: number;
  thumbnailUrl: string | null;
};

function asObject(value: unknown): PlainObject {
  return value && typeof value === "object" ? (value as PlainObject) : {};
}

function text(value: unknown, fallback = "-") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function textOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function formatDate(value: unknown, fallback = "-") {
  if (typeof value !== "string" || !value.trim()) {
    return fallback;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return fallback;
  }

  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(date)
    .replace(/\//g, "-");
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

  if (typeof value === "string" && value.trim()) {
    return value;
  }

  return "-";
}

function normalizeAssetType(value: unknown): AssetRow["assetType"] {
  const raw = text(value, "other").toLowerCase();
  if (raw === "video" || raw === "image" || raw === "audio") return raw;
  return "other";
}

function buildUnderstandingState(
  asset: UserAssetRecord,
  understanding: AssetUnderstandingRecord | null,
): Pick<AssetRow, "understandingStatus" | "understandingDate" | "understandingState"> {
  if (understanding?.status === "ready") {
    return {
      understandingStatus: "已理解",
      understandingDate: formatDate(understanding.updatedAt),
      understandingState: "ready",
    };
  }

  if (understanding?.status === "failed") {
    return {
      understandingStatus: "理解失败",
      understandingDate: formatDate(understanding.updatedAt),
      understandingState: "failed",
    };
  }

  if (understanding?.status === "processing" || understanding?.status === "pending") {
    return {
      understandingStatus: "理解中",
      understandingDate: formatDate(understanding.updatedAt ?? understanding.createdAt),
      understandingState: "processing",
    };
  }

  if (asset.preprocessStatus === "ready") {
    return {
      understandingStatus: "待理解",
      understandingDate: formatDate(asset.updatedAt),
      understandingState: "waiting",
    };
  }

  if (asset.preprocessStatus === "failed") {
    return {
      understandingStatus: "预处理失败",
      understandingDate: formatDate(asset.updatedAt),
      understandingState: "failed",
    };
  }

  if (asset.preprocessStatus === "processing" || asset.preprocessStatus === "pending") {
    return {
      understandingStatus: "预处理中",
      understandingDate: formatDate(asset.updatedAt),
      understandingState: "processing",
    };
  }

  return {
    understandingStatus: "待预处理",
    understandingDate: formatDate(asset.updatedAt),
    understandingState: "waiting",
  };
}

function buildCoverage(understanding: AssetUnderstandingRecord | null) {
  if (!understanding || understanding.status !== "ready") {
    return 0;
  }

  const capabilities = understanding.detectedCapabilities?.filter(Boolean).length ?? 0;
  const slots = understanding.usableSlotTypes?.filter(Boolean).length ?? 0;
  return Math.min(100, capabilities * 12 + slots * 16);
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
  const capabilities = understanding?.detectedCapabilities?.filter(Boolean) ?? [];
  const slots = understanding?.usableSlotTypes?.filter(Boolean) ?? [];
  const status = buildUnderstandingState(asset, understanding);

  return {
    id: asset.id,
    fileName: asset.fileName,
    assetType,
    durationText: assetType === "video" ? formatDuration(asset.durationMs) : "-",
    fileSizeText: fileSizeText(asset.fileSize),
    uploadedAt: formatDateTime(asset.createdAt),
    primaryTag: capabilities[0] ?? slots[0] ?? "-",
    secondaryTag: capabilities[1] ?? slots[1] ?? "-",
    understandingStatus: status.understandingStatus,
    understandingDate: status.understandingDate,
    understandingState: status.understandingState,
    coverage: buildCoverage(understanding),
    thumbnailUrl: projectId ? `/api/projects/${projectId}/assets/${asset.id}/preview` : null,
  };
}

export function AssetManagementPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [currentProjectId, setCurrentProjectId] = useState("");
  const [assets, setAssets] = useState<UserAssetRecord[]>([]);
  const [understandings, setUnderstandings] = useState<Record<string, AssetUnderstandingRecord | null>>({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<"upload" | "batch-preprocess" | string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"all" | "video" | "image" | "audio">("all");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const assetRows = useMemo(
    () => assets.map((asset) => buildAssetRow(currentProjectId, asset, understandings[asset.id] ?? null)),
    [assets, currentProjectId, understandings],
  );

  const filteredRows = useMemo(() => {
    return assetRows.filter((row) => {
      if (tab !== "all" && row.assetType !== tab) return false;
      if (typeFilter && row.assetType !== typeFilter) return false;
      if (statusFilter && row.understandingStatus !== statusFilter) return false;

      if (search) {
        const haystack = `${row.fileName} ${row.primaryTag} ${row.secondaryTag}`.toLowerCase();
        if (!haystack.includes(search.toLowerCase())) return false;
      }

      return true;
    });
  }, [assetRows, search, statusFilter, tab, typeFilter]);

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
      // ignore context persistence failures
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
        message: error instanceof Error ? error.message : "素材管理数据加载失败",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadWorkspace();
  }, []);

  async function uploadAsset(file: File) {
    if (!currentProjectId) {
      setFeedback({ tone: "error", message: "当前没有可用项目。" });
      return;
    }

    setSubmitting("upload");
    setFeedback(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const payload = await requestJson<{ data?: { userAsset?: UserAssetRecord } }>(
        `/api/projects/${currentProjectId}/assets`,
        {
          method: "POST",
          body: formData,
        },
      );

      const assetId = textOrNull(payload.data?.userAsset ? asObject(payload.data.userAsset).id : null);
      if (assetId) {
        await requestJson(`/api/projects/${currentProjectId}/assets/${assetId}/preprocess`, {
          method: "POST",
        });
      }

      setFeedback({ tone: "success", message: "素材已上传，并已发起预处理。" });
      await loadWorkspace();
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "素材上传失败",
      });
    } finally {
      setSubmitting(null);
    }
  }

  async function handleBatchPreprocess() {
    const candidates = assets.filter((asset) => asset.preprocessStatus !== "ready");

    if (!currentProjectId || !candidates.length) {
      setFeedback({ tone: "error", message: "当前没有需要预处理的素材。" });
      return;
    }

    setSubmitting("batch-preprocess");
    setFeedback(null);

    try {
      await Promise.all(
        candidates.map((asset) =>
          requestJson(`/api/projects/${currentProjectId}/assets/${asset.id}/preprocess`, { method: "POST" }),
        ),
      );

      setFeedback({ tone: "success", message: `已发起 ${candidates.length} 个素材的预处理。` });
      await loadWorkspace();
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "批量预处理失败",
      });
    } finally {
      setSubmitting(null);
    }
  }

  async function handleRowAction(row: AssetRow) {
    if (!currentProjectId) return;

    if (row.understandingState === "ready") {
      await persistContext(currentProjectId);
      window.location.assign(`/asset-library/asset-understanding?projectId=${currentProjectId}`);
      return;
    }

    const actionKey =
      row.understandingStatus === "待预处理" ||
      row.understandingStatus === "预处理中" ||
      row.understandingStatus === "预处理失败"
        ? "preprocess"
        : "understanding";

    setSubmitting(row.id);
    setFeedback(null);

    try {
      await requestJson(`/api/projects/${currentProjectId}/assets/${row.id}/${actionKey}`, {
        method: "POST",
      });

      setFeedback({
        tone: "success",
        message: actionKey === "preprocess" ? "已发起素材预处理。" : "已发起素材理解。",
      });
      await loadWorkspace();
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "素材操作失败",
      });
    } finally {
      setSubmitting(null);
    }
  }

  function getRowActionLabel(row: AssetRow) {
    if (row.understandingState === "ready") return "查看理解";
    if (
      row.understandingStatus === "待预处理" ||
      row.understandingStatus === "预处理中" ||
      row.understandingStatus === "预处理失败"
    ) {
      return "预处理";
    }
    return "开始理解";
  }

  return (
    <AppShell sidebar={<Sidebar />} header={<PageHeader minimal />}>
      <PageContainer breadcrumbs={["素材库", "素材管理"]}>
        <div className="ac-assets-page">
          {feedback ? (
            <div className={`ac-assets-page__feedback ac-assets-page__feedback--${feedback.tone}`}>
              {feedback.message}
            </div>
          ) : null}

          <input
            ref={fileInputRef}
            type="file"
            className="ac-assets-page__file-input"
            accept="video/*,image/*,audio/*"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.currentTarget.value = "";
              if (file) {
                void uploadAsset(file);
              }
            }}
          />

          <div className="ac-assets-page__hero">
            <div>
              <div className="ac-assets-page__hero-title-row">
                <Typography.Title level="h1" className="ac-assets-page__hero-title">
                  用户素材管理
                </Typography.Title>
                <span className="ac-assets-page__hero-count">{assetRows.length}</span>
              </div>
              <Typography.Paragraph className="ac-assets-page__hero-subtitle">
                管理和查看项目中的所有用户素材文件，支持上传、预处理和内容理解。
              </Typography.Paragraph>
            </div>

            <Space size={14}>
              <Button
                theme="primary"
                size="large"
                icon={<UploadIcon />}
                loading={submitting === "upload"}
                disabled={!currentProjectId}
                onClick={() => fileInputRef.current?.click()}
              >
                上传素材
              </Button>
              <Button
                variant="outline"
                size="large"
                icon={<CollectionIcon />}
                loading={submitting === "batch-preprocess"}
                disabled={!assets.length}
                onClick={() => {
                  void handleBatchPreprocess();
                }}
              >
                批量预处理
              </Button>
            </Space>
          </div>

          <div className="ac-assets-page__layout">
            <div className="ac-assets-page__main">
              <SectionCard className="ac-assets-card">
                <div className="ac-assets-toolbar">
                  <div className="ac-assets-tabs">
                    <button
                      type="button"
                      className={tab === "all" ? "ac-assets-tab ac-assets-tab--active" : "ac-assets-tab"}
                      onClick={() => setTab("all")}
                    >
                      <CollectionIcon size="14px" />
                      <span>全部素材</span>
                      <strong>{tabCounts.all}</strong>
                    </button>
                    <button
                      type="button"
                      className={tab === "video" ? "ac-assets-tab ac-assets-tab--active" : "ac-assets-tab"}
                      onClick={() => setTab("video")}
                    >
                      <PlayCircleIcon size="14px" />
                      <span>视频</span>
                      <strong>{tabCounts.video}</strong>
                    </button>
                    <button
                      type="button"
                      className={tab === "image" ? "ac-assets-tab ac-assets-tab--active" : "ac-assets-tab"}
                      onClick={() => setTab("image")}
                    >
                      <ImageIcon size="14px" />
                      <span>图片</span>
                      <strong>{tabCounts.image}</strong>
                    </button>
                    <button
                      type="button"
                      className={tab === "audio" ? "ac-assets-tab ac-assets-tab--active" : "ac-assets-tab"}
                      onClick={() => setTab("audio")}
                    >
                      <FileIcon size="14px" />
                      <span>音频</span>
                      <strong>{tabCounts.audio}</strong>
                    </button>
                  </div>

                  <div className="ac-assets-filters">
                    <Input
                      value={search}
                      onChange={(value) => setSearch(String(value))}
                      prefixIcon={<SearchIcon />}
                      placeholder="搜索素材名称、标签或内容..."
                      className="ac-assets-search"
                    />
                    <Select
                      value={typeFilter}
                      onChange={(value) => setTypeFilter(String(value))}
                      options={[
                        { label: "素材类型", value: "" },
                        { label: "视频", value: "video" },
                        { label: "图片", value: "image" },
                        { label: "音频", value: "audio" },
                      ]}
                      clearable={false}
                    />
                    <Select
                      value={statusFilter}
                      onChange={(value) => setStatusFilter(String(value))}
                      options={[
                        { label: "处理状态", value: "" },
                        { label: "已理解", value: "已理解" },
                        { label: "理解中", value: "理解中" },
                        { label: "待理解", value: "待理解" },
                        { label: "预处理中", value: "预处理中" },
                        { label: "待预处理", value: "待预处理" },
                        { label: "理解失败", value: "理解失败" },
                        { label: "预处理失败", value: "预处理失败" },
                      ]}
                      clearable={false}
                    />
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearch("");
                        setTypeFilter("");
                        setStatusFilter("");
                      }}
                    >
                      重置
                    </Button>
                  </div>
                </div>

                <div className="ac-assets-table">
                  <div className="ac-assets-table__head">
                    <span className="ac-assets-table__checkbox" />
                    <span>素材信息</span>
                    <span>类型</span>
                    <span>时长</span>
                    <span>能力标签</span>
                    <span>理解状态</span>
                    <span>覆盖度</span>
                    <span>操作</span>
                  </div>

                  {loading ? (
                    <div className="ac-assets-table__loading">
                      <Skeleton rowCol={[{ width: "100%", height: "420px" }]} animation="gradient" />
                    </div>
                  ) : filteredRows.length ? (
                    filteredRows.map((row) => (
                      <div key={row.id} className="ac-assets-table__row">
                        <span className="ac-assets-table__checkbox" />
                        <div className="ac-assets-table__asset">
                          <div
                            className={`ac-assets-thumb${row.thumbnailUrl ? "" : " ac-assets-thumb--empty"}`}
                            style={row.thumbnailUrl ? { backgroundImage: `url("${row.thumbnailUrl}")` } : undefined}
                          >
                            {row.durationText !== "-" ? (
                              <span className="ac-assets-thumb__duration">{row.durationText}</span>
                            ) : null}
                          </div>
                          <div className="ac-assets-table__asset-meta">
                            <div className="ac-assets-table__asset-name">{row.fileName}</div>
                            <div className="ac-assets-table__asset-sub">上传于 {row.uploadedAt}</div>
                            <div className="ac-assets-table__asset-size">{row.fileSizeText}</div>
                          </div>
                        </div>

                        <div className="ac-assets-type-pill">
                          {row.assetType === "video" ? (
                            <PlayCircleIcon size="14px" />
                          ) : row.assetType === "image" ? (
                            <ImageIcon size="14px" />
                          ) : (
                            <FileIcon size="14px" />
                          )}
                        </div>

                        <span className="ac-assets-table__duration">{row.durationText}</span>

                        <div className="ac-assets-tags">
                          <span className="ac-assets-tag">{row.primaryTag}</span>
                          <span className="ac-assets-tag">{row.secondaryTag}</span>
                        </div>

                        <div className="ac-assets-status">
                          <div className={`ac-assets-status__label ac-assets-status__label--${row.understandingState}`}>
                            <CheckCircleFilledIcon size="14px" />
                            <span>{row.understandingStatus}</span>
                          </div>
                          <div className="ac-assets-status__date">{row.understandingDate}</div>
                        </div>

                        <div className="ac-assets-coverage">
                          <strong>{row.coverage}%</strong>
                          <div className="ac-assets-coverage__track">
                            <div className="ac-assets-coverage__fill" style={{ width: `${row.coverage}%` }} />
                          </div>
                        </div>

                        <div className="ac-assets-actions">
                          <Button
                            variant="outline"
                            size="small"
                            onClick={() => window.open(row.thumbnailUrl ?? "", "_blank", "noopener,noreferrer")}
                            disabled={!row.thumbnailUrl}
                          >
                            预览
                          </Button>
                          <Button
                            theme="primary"
                            size="small"
                            loading={submitting === row.id}
                            onClick={() => {
                              void handleRowAction(row);
                            }}
                          >
                            {getRowActionLabel(row)}
                          </Button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="ac-assets-table__empty">当前没有符合筛选条件的真实素材数据。</div>
                  )}
                </div>

                <div className="ac-assets-footer">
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
