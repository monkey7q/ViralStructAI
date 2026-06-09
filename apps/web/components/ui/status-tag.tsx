"use client";

import { Tag } from "tdesign-react";

type StatusTagProps = {
  value?: string | null;
};

const STATUS_TEXT: Record<string, string> = {
  draft: "草稿",
  uploaded: "已上传",
  pending: "排队中",
  processing: "处理中",
  ready: "已完成",
  success: "成功",
  failed: "失败",
  unknown: "未知",
};

function getTheme(
  value?: string | null,
): "default" | "success" | "warning" | "danger" | "primary" {
  if (value === "ready" || value === "success") return "success";
  if (value === "processing" || value === "pending") return "warning";
  if (value === "failed") return "danger";
  if (value === "uploaded") return "primary";
  return "default";
}

export function StatusTag({ value }: StatusTagProps) {
  const normalized = value && value.trim() ? value : "unknown";

  return (
    <Tag theme={getTheme(normalized)} variant="light-outline">
      {STATUS_TEXT[normalized] ?? normalized}
    </Tag>
  );
}
