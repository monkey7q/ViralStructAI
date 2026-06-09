"use client";

import { Menu } from "tdesign-react";
import { usePathname, useRouter } from "next/navigation";
import {
  AppIcon,
  CollectionIcon,
  DashboardIcon,
  DataSearchIcon,
  RootListIcon,
  TemplateIcon,
  TimeIcon,
  VideoIcon,
  UserCircleIcon,
} from "tdesign-icons-react";

const DEFAULT_EXPANDED = ["/reference-analysis", "/asset-library", "/generation-center"];
const ROUTE_MAP: Record<string, string> = {
  "/overview": "/",
  "/projects": "/projects",
  "/reference-analysis/video-analysis": "/reference-analysis/video-analysis",
  "/reference-analysis/structure-template": "/reference-analysis/structure-template",
  "/asset-library/asset-management": "/asset-library/asset-management",
  "/asset-library/asset-understanding": "/asset-library/asset-understanding",
  "/generation-center/gap-analysis": "/generation-center/gap-analysis",
  "/generation-center/version-generation": "/generation-center/version-generation",
  "/timeline": "/timeline",
};

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const activeMenu =
    pathname === "/projects"
      ? "/projects"
      : pathname === "/reference-analysis/video-analysis"
        ? "/reference-analysis/video-analysis"
        : pathname === "/reference-analysis/structure-template"
          ? "/reference-analysis/structure-template"
          : pathname === "/asset-library/asset-management"
            ? "/asset-library/asset-management"
            : pathname === "/asset-library/asset-understanding"
              ? "/asset-library/asset-understanding"
              : pathname === "/generation-center/gap-analysis"
                ? "/generation-center/gap-analysis"
                : pathname === "/generation-center/version-generation"
                  ? "/generation-center/version-generation"
                  : pathname === "/timeline"
                    ? "/timeline"
                    : "/overview";

  return (
    <Menu
      className="ac-starter-shell__menu"
      width="272px"
      value={activeMenu}
      defaultExpanded={DEFAULT_EXPANDED}
      onChange={(value) => {
        const nextPath = ROUTE_MAP[String(value)];
        if (!nextPath || nextPath === pathname) return;
        router.push(nextPath);
      }}
      logo={
        <div className="ac-menu-brand">
          <div className="ac-menu-logo__mark">A</div>
          <div className="ac-menu-brand__meta">
            <div className="ac-menu-brand__title">AttentionCut</div>
            <div className="ac-menu-brand__subtitle">AI 短视频结构迁移工作台</div>
          </div>
        </div>
      }
      operations={
        <div className="ac-menu-user">
          <div className="ac-menu-user__avatar">
            <UserCircleIcon size="22px" />
          </div>
          <div className="ac-menu-user__meta">
            <div className="ac-menu-user__name">Demo User</div>
            <div className="ac-menu-user__desc">团队版</div>
          </div>
        </div>
      }
    >
      <Menu.MenuItem value="/overview" icon={<DashboardIcon />}>
        概览
      </Menu.MenuItem>

      <Menu.MenuItem value="/projects" icon={<AppIcon />}>
        项目
      </Menu.MenuItem>

      <Menu.SubMenu value="/reference-analysis" title="参考分析" icon={<DataSearchIcon />}>
        <Menu.MenuItem value="/reference-analysis/video-analysis" icon={<VideoIcon />}>
          视频分析
        </Menu.MenuItem>
        <Menu.MenuItem value="/reference-analysis/structure-template" icon={<TemplateIcon />}>
          结构模板
        </Menu.MenuItem>
      </Menu.SubMenu>

      <Menu.SubMenu value="/asset-library" title="素材库" icon={<CollectionIcon />}>
        <Menu.MenuItem value="/asset-library/asset-management" icon={<CollectionIcon />}>
          素材管理
        </Menu.MenuItem>
        <Menu.MenuItem value="/asset-library/asset-understanding" icon={<DataSearchIcon />}>
          素材理解
        </Menu.MenuItem>
      </Menu.SubMenu>

      <Menu.SubMenu value="/generation-center" title="迁移生成" icon={<RootListIcon />}>
        <Menu.MenuItem value="/generation-center/gap-analysis" icon={<DataSearchIcon />}>
          缺口分析
        </Menu.MenuItem>
        <Menu.MenuItem value="/generation-center/version-generation" icon={<RootListIcon />}>
          版本生成
        </Menu.MenuItem>
      </Menu.SubMenu>

      <Menu.MenuItem value="/timeline" icon={<TimeIcon />}>
        时间线
      </Menu.MenuItem>
    </Menu>
  );
}
