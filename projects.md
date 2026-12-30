---
layout: default
title: "项目作品"
permalink: /projects/
---

{% assign all_projects = site.projects | sort: "order" %}
{% assign main_projects = all_projects | where_exp: "item", "item.status != 'archived'" %}
{% assign archived_projects = all_projects | where: "status", "archived" %}
{% assign ic_projects = main_projects | where: "category", "数字 IC" %}
{% assign fpga_projects = main_projects | where: "category", "FPGA" %}
{% assign embedded_projects = main_projects | where: "category", "嵌入式" %}
{% assign tool_projects = main_projects | where: "category", "工具与应用" %}

<header class="page-intro">
  <p class="section-kicker">PROJECT ARCHIVE</p>
  <h1 class="page-title">项目作品</h1>
  <p>按工程主线整理的数字 IC、FPGA、嵌入式系统与效率工具项目。点击任意卡片可查看架构设计、关键实现与验证结果。</p>
</header>

<section class="project-catalog" data-project-filter-root>
  <div class="project-toolbar">
    <div class="filter-pills" role="tablist" aria-label="按方向筛选项目">
      <button type="button" class="filter-pill is-active" data-filter="all" aria-pressed="true">全部 <span>{{ main_projects | size }}</span></button>
      <button type="button" class="filter-pill" data-filter="数字 IC" aria-pressed="false">数字 IC <span>{{ ic_projects | size }}</span></button>
      <button type="button" class="filter-pill" data-filter="FPGA" aria-pressed="false">FPGA <span>{{ fpga_projects | size }}</span></button>
      <button type="button" class="filter-pill" data-filter="嵌入式" aria-pressed="false">嵌入式 <span>{{ embedded_projects | size }}</span></button>
      <button type="button" class="filter-pill" data-filter="工具与应用" aria-pressed="false">工具与应用 <span>{{ tool_projects | size }}</span></button>
    </div>
    <label class="project-search">
      <span class="sr-only">搜索项目</span>
      <input type="search" data-project-search placeholder="搜索项目名称、接口或工具（如 Verilog、PCIe、RISC-V）">
    </label>
  </div>

  <p class="filter-summary" data-filter-summary>共显示 {{ main_projects | size }} 个核心项目</p>

  <div class="project-grid project-grid-wide" data-project-list>
    {% for project in main_projects %}
      {% include project-card.html project=project highlight_limit=3 stack_limit=5 %}
    {% endfor %}
  </div>

  <p class="filter-empty" data-filter-empty hidden>没有匹配当前条件的项目，可以尝试切换分类或清空搜索词。</p>
</section>

{% if archived_projects.size > 0 %}
<section class="archive-section">
  <div class="section-heading compact">
    <div>
      <p class="section-kicker">EARLY ARCHIVE</p>
      <h2>早期归档</h2>
    </div>
  </div>
  <div class="archive-list">
    {% for project in archived_projects %}
    <article class="archive-item">
      <div class="archive-item-info">
        <div class="archive-item-head">
          <h3><a href="{{ project.url | relative_url }}">{{ project.title }}</a></h3>
          {% include project-status.html status=project.status %}
        </div>
        <p>{{ project.excerpt | strip_html }}</p>
      </div>
      <div class="archive-item-links">
        <a href="{{ project.url | relative_url }}">查看记录 →</a>
        {% if project.github and project.github != "" %}<a href="{{ project.github }}" target="_blank" rel="noopener">GitHub ↗</a>{% endif %}
      </div>
    </article>
    {% endfor %}
  </div>
</section>
{% endif %}
