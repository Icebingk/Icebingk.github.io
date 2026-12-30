---
layout: project
title: "个人技术博客"
order: 10
category: "工具与应用"
featured: false
status: "active"
github: "https://github.com/Icebingk/Icebingk.github.io"
demo: "https://icebingk.github.io"
stack:
  - Jekyll
  - Liquid
  - CSS
  - JavaScript
  - GitHub Pages
highlights:
  - "基于 Jekyll Collection 组织项目作品与技术博客"
  - "零前端框架，纯 CSS 变量实现双主题与响应式布局"
  - "GitHub Pages 自动构建与资源时间戳防缓存"
excerpt: "基于 Jekyll 与 GitHub Pages 的静态个人主页与项目展示站，支持分类筛选、双主题切换与响应式阅读体验。"
---

## 项目目标

这个网站用于集中展示个人介绍、技术能力、工程项目和学习文章。与只放联系方式的简历页不同，网站希望让访问者可以继续点进项目详情，了解项目背景、实际工作、技术路线和验证结果。

## 内容结构

- **首页：** 展示技术方向、代表项目、当前学习重点和进入题库的快捷入口。
- **关于：** 说明 FPGA、数字 IC、嵌入式和工具链能力，并按经历组织个人信息。
- **项目：** 使用 Jekyll Collection 管理项目，项目内容保存在独立 Markdown 文件中。
- **博客：** 通过文章记录工程复盘和学习笔记。
- **题库入口：** 连接到独立部署的牛客专项知识题库，形成“作品展示 + 实际工具”的组合。

## 页面实现

网站使用 Jekyll 和 Liquid 生成静态页面。YAML Front Matter 保存标题、状态、仓库、演示地址和摘要，模板负责统一渲染。CSS 变量构成亮色与暗色主题，JavaScript 记住用户选择并支持系统主题。

项目针对桌面和手机分别设计导航与卡片布局。移动端使用汉堡菜单和更紧凑的内容间距；桌面端保留更完整的网格与视觉层级。页面不依赖大型前端框架，便于直接由 GitHub Pages 构建。

## 动态交互

- 首页背景包含可见的动态光晕、网格和粒子效果，用于增强科技感。
- 项目卡片支持指针跟随高光、悬停抬升和轻微倾斜反馈。
- 页面滚动时内容分批进入，数字统计具有递增动画。
- 移动端提供触摸反馈，并为低性能设备控制动画开销。
- 遵循 prefers-reduced-motion：用户要求减少动态效果时自动关闭非必要动画。

## 发布与缓存

仓库推送后由 GitHub Pages 自动构建发布。静态资源链接加入基于构建时间的版本参数，避免浏览器长期使用旧 CSS 或 JavaScript，解决“代码已更新但页面看不到效果”的缓存问题。

## 核心代码节选

### 1. Jekyll Collection 数据驱动项目卡片

每个项目只需在 `_projects/*.md` 维护统一的 Front Matter（`order`、`category`、`highlights`、`stack` 等），公共模板 `_includes/project-card.html` 在构建期生成结构化卡片与前端搜索索引属性，避免页面间重复维护 HTML。

<p class="code-caption"><strong>_includes/project-card.html</strong> · 复用的项目卡片模板</p>

```liquid
{% raw %}{% assign p = include.project %}
{% capture search_blob %}{{ p.title }} {{ p.category }} {{ p.excerpt }} {% if p.stack %}{{ p.stack | join: ' ' }}{% endif %}{% endcapture %}
<article class="project-card project-card-rich"
         data-project-card
         data-featured="{% if p.featured %}true{% else %}false{% endif %}"
         data-category="{{ p.category | default: '其他' }}"
         data-search="{{ search_blob | strip_html | downcase | escape }}">
  <a href="{{ p.url | relative_url }}" class="project-card-main">
    <div class="project-card-topline">
      {% if p.category %}<span class="project-category">{{ p.category }}</span>{% endif %}
      {% include project-status.html status=p.status %}
    </div>
    <h3>{{ p.title }}</h3>
    {% if p.highlights and p.highlights.size > 0 %}
    <ul class="project-highlights">
      {% for item in p.highlights limit: 3 %}<li>{{ item }}</li>{% endfor %}
    </ul>
    {% endif %}
  </a>
</article>{% endraw %}
```

### 2. 零框架项目分类筛选与关键词搜索

首页与项目目录复用同一段原生 JS 控制器，依据 `data-category`、`data-featured` 和 `data-search` 即时过滤卡片并同步数量提示。

<p class="code-caption"><strong>assets/js/main.js</strong> · 零依赖分类筛选控制器</p>

```javascript
function applyFilter() {
  var keyword = searchInput ? searchInput.value.trim().toLowerCase() : '';
  var visibleCount = 0;

  cards.forEach(function (card) {
    var category = card.getAttribute('data-category') || '';
    var isFeatured = card.getAttribute('data-featured') === 'true';
    var searchBlob = card.getAttribute('data-search') || '';

    var matchesCategory =
      activeFilter === 'all' ||
      (activeFilter === 'featured' ? isFeatured : category === activeFilter);
    var matchesSearch = !keyword || searchBlob.indexOf(keyword) !== -1;
    var show = matchesCategory && matchesSearch;

    card.hidden = !show;
    if (show) visibleCount += 1;
  });

  if (emptyNotice) emptyNotice.hidden = visibleCount > 0;
}
```

## 当前成果

网站已完成响应式布局、双主题、项目集合、博客入口、交互动效和线上部署。当前阶段继续补充每个项目的工程细节，让主页不仅“好看”，也能真实说明做过什么、如何实现和怎样验证。

## 技术栈

Jekyll · Liquid · Markdown · HTML · CSS · JavaScript · GitHub Pages · GitHub Actions
