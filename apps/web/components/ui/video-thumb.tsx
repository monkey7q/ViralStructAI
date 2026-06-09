"use client";

import { Badge, Typography } from "tdesign-react";
import { ImageIcon, VideoIcon } from "tdesign-icons-react";
import { StatusTag } from "./status-tag";

type VideoThumbProps = {
  title: string;
  subtitle?: string;
  duration?: string;
  status?: string | null;
  kind?: "video" | "image";
  coverTone?: "warm" | "dark" | "blue" | "neutral";
  coverUrl?: string | null;
  dateText?: string;
};

export function VideoThumb({
  title,
  subtitle,
  duration,
  status,
  kind = "video",
  coverTone = "warm",
  coverUrl,
  dateText,
}: VideoThumbProps) {
  const Icon = kind === "image" ? ImageIcon : VideoIcon;
  const coverClassName = coverUrl
    ? "ac-video-thumb__cover ac-video-thumb__cover--image"
    : `ac-video-thumb__cover ac-video-thumb__cover--${coverTone}`;

  return (
    <div className="ac-video-thumb">
      <div
        className={coverClassName}
        style={coverUrl ? { backgroundImage: `url("${coverUrl}")` } : undefined}
      >
        <div className="ac-video-thumb__cover-icon">
          <Icon size="16px" />
        </div>
        {duration ? <Badge count={duration} className="ac-video-thumb__badge" /> : null}
      </div>
      <div className="ac-video-thumb__meta">
        <Typography.Text className="ac-video-thumb__title">{title}</Typography.Text>
        {subtitle ? <Typography.Text theme="secondary">{subtitle}</Typography.Text> : null}
        <div className="ac-video-thumb__footer">
          <StatusTag value={status} />
          {dateText ? <Typography.Text theme="secondary">{dateText}</Typography.Text> : null}
        </div>
      </div>
    </div>
  );
}
