"use client";

import { Layout } from "tdesign-react";
import type { ReactNode } from "react";

type AppShellProps = {
  sidebar: ReactNode;
  header: ReactNode;
  children: ReactNode;
};

export function AppShell({ sidebar, header, children }: AppShellProps) {
  return (
    <Layout className="ac-starter-shell">
      {sidebar}
      <Layout className="ac-starter-shell__main">
        {header}
        {children}
      </Layout>
    </Layout>
  );
}
