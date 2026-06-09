AttentionCut UI 实现规则

技术约束：

1. 当前项目是 Next.js，不允许迁移到 Vite。
2. 使用 TDesign React 组件。
3. 不允许引入 react-router。
4. 不允许修改现有 API、业务逻辑、数据结构。
5. 页面组件优先拆分，不要写巨大 page.tsx。

视觉规则：

1. 整体风格参考当前 UI 参考图,文件路径为D:\ViralStructAI\docs\ui\ +TDesign Starter。
2. 左侧 Sidebar 固定。。
3. 内容区使用白色 Card。
4. 主色为蓝色。
5. 状态使用 Tag 展示。
6. 图标统一使用 tdesign-icons-react。
7. 禁止 emoji、随机颜色、随机阴影、随机 margin。

页面规则：

1. 每个页面必须有 PageHeader。
2. 每个页面必须复用 AppShell。
3. 卡片间距统一。
4. 表格、卡片、按钮必须响应式。
5. 时间线页不是项目进度页，而是视频结构时间线页。
