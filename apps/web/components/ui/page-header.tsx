"use client";

import { Button, Input, Layout, Space } from "tdesign-react";
import { NotificationIcon, SearchIcon, ViewListIcon } from "tdesign-icons-react";
import type { ReactNode } from "react";

type PageHeaderProps = {
  actions?: ReactNode;
  minimal?: boolean;
};

export function PageHeader({ actions, minimal = false }: PageHeaderProps) {
  return (
    <Layout.Header className={minimal ? "ac-starter-header ac-starter-header--minimal" : "ac-starter-header"}>
      {minimal ? (
        <div className="ac-starter-header__placeholder" />
      ) : (
        <>
          <Space align="center">
            <Button shape="square" size="large" variant="text" icon={<ViewListIcon />} />
            <Input className="ac-header-search" placeholder="请输入搜索内容" prefixIcon={<SearchIcon />} />
          </Space>
          <Space align="center">
            {actions}
            <Button shape="square" size="large" variant="text" icon={<NotificationIcon />} />
          </Space>
        </>
      )}
    </Layout.Header>
  );
}
