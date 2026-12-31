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
  - "Jekyll Collection 统一管理项目元数据、卡片渲染与上下篇导航"
  - "原生 Canvas 3D 投影 + CSS preserve-3d 构建无边框交互式硬件视觉舞台"
  - "零前端框架，支持双主题持久化、前端实时筛选与深色 IDE 代码块增强"
excerpt: "基于 Jekyll 与 GitHub Pages 的零框架个人项目作品集，围绕 Collection 数据驱动、3D 硬件视觉舞台与前端实时检索展开实现。"
---

## 设计取舍与技术选型

这个站点用于集中归档数字 IC、FPGA 和嵌入式项目。技术选型上放弃了 React / Next.js 等重型前端构建链，直接采用 GitHub Pages 原生支持的 Jekyll 3.10 + 原生 CSS 和 JavaScript。这样写完一篇 Markdown 项目复盘后，推送到 `master` 就能由 GitHub Pages 自动编译上线，不需维护 Node 依赖或自定义 CI 脚本。

页面布局以项目为中心：首页弱化个人履历卡片，首屏左侧直出项目方向入口，右侧用无边框 3D 交互舞台呈现立体芯片、六面源码立方和 3D 代码星云，下方直接接核心项目网格和实时分类筛选。

## 核心实现拆解

### 1. Jekyll Collection 数据驱动与模板复用

所有项目存放在 `_projects/` 目录，通过统一的 YAML Front Matter 声明 `order`、`category`、`featured`、`status`、`stack` 和 `highlights`。首页和项目列表页共用 `_includes/project-card.html` 模板，构建期自动生成分类色标、中文状态徽章、`</> 含源码` 标记以及用于前端检索的 `data-search` 索引串，避免多处复制粘贴 HTML。

<p class="code-caption"><strong>_includes/project-card.html</strong> · 基于 Front Matter 的复用卡片模板</p>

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

### 2. 无边框 3D 硬件舞台与双主题适配

首页右侧的 3D 展示区由两层协同完成：底层是 HiDPI HTML5 Canvas，用透视投影矩阵实时绘制深度排序的 3D 粒子场、硅晶环面、二十面体晶核和公转代码语句；上层叠加 CSS `preserve-3d` 构筑的多层立体芯片与六面代码立方体。两者共用同一套旋转角和拖拽惯性阻尼状态，并借助径向 `mask-image` 羽化边缘融入页面背景。

为了防止浅色主题下发光青色线条泛白看不清，渲染循环每帧读取 `html.dark` 状态，在深色模式采用 `lighter` 叠加发光色，浅色模式切换为 `source-over` 深蓝与靛蓝高对比色。

### 3. 零依赖筛选、IDE 代码框与防缓存策略

项目筛选与搜索由原生 JS 匹配卡片上的 `data-category` 和 `data-search` 属性完成；项目详情页的代码块加载后，脚本自动把紧邻上方的 `.code-caption` 路径融入深色编辑器顶栏，并附带语言徽章与一键复制按钮。

GitHub Pages 静态资源容易被浏览器强缓存。我们在 `_includes/head.html` 和 `_layouts/default.html` 中给 CSS 和 JS 链接拼接构建时间戳 `?v={{ site.time | date: '%s' }}`，确保每次推送新版本后访客端能及时拿到最新资源。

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

## 技术栈

Jekyll · Liquid · Markdown · HTML · CSS · JavaScript · HTML5 Canvas · GitHub Pages
