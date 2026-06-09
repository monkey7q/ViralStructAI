"use client";

import { Breadcrumb, Layout } from "tdesign-react";
import type { ReactNode } from "react";

type PageContainerProps = {
  breadcrumbs: string[];
  children: ReactNode;
};

export function PageContainer({ breadcrumbs, children }: PageContainerProps) {
  return (
    <Layout.Content className="ac-page">
      <Breadcrumb className="ac-page__breadcrumb">
        {breadcrumbs.map((item) => (
          <Breadcrumb.BreadcrumbItem key={item}>{item}</Breadcrumb.BreadcrumbItem>
        ))}
      </Breadcrumb>
      {children}
    </Layout.Content>
  );
}
