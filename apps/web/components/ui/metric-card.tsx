"use client";

import { Card, Typography } from "tdesign-react";
import type { ReactNode } from "react";

type MetricCardProps = {
  title: string;
  value: string | number;
  desc: string;
  descTooltip?: string;
  hint?: string;
  icon?: ReactNode;
  tone?: "blue" | "purple" | "green" | "orange";
  className?: string;
};

export function MetricCard({
  title,
  value,
  desc,
  descTooltip,
  hint,
  icon,
  tone = "blue",
  className,
}: MetricCardProps) {
  return (
    <Card
      bordered={false}
      className={className ? `ac-metric-card ac-metric-card--${tone} ${className}` : `ac-metric-card ac-metric-card--${tone}`}
    >
      <div className="ac-metric-card__body">
        {icon ? <div className="ac-metric-card__icon">{icon}</div> : null}
        <div className="ac-metric-card__content">
          <div className="ac-metric-card__title">{title}</div>
          <div className="ac-metric-card__value">{value}</div>
          {descTooltip ? (
            <div className="ac-ui-tooltip" data-tooltip={descTooltip}>
              <div className="ac-metric-card__desc">{desc}</div>
            </div>
          ) : (
            <div className="ac-metric-card__desc">{desc}</div>
          )}
          {hint ? <Typography.Text className="ac-metric-card__hint">{hint}</Typography.Text> : null}
        </div>
      </div>
    </Card>
  );
}
