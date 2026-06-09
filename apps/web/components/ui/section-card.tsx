"use client";

import { Card } from "tdesign-react";
import type { ReactNode } from "react";

type SectionCardProps = {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
};

export function SectionCard({ title, subtitle, actions, children, className }: SectionCardProps) {
  return (
    <Card
      title={title}
      subtitle={subtitle}
      actions={actions}
      bordered={false}
      className={className ? `ac-section-card ${className}` : "ac-section-card"}
    >
      {children}
    </Card>
  );
}
