---
layout: project
title: "牛客专项知识题库"
order: 6
category: "工具与应用"
featured: true
status: "active"
github: "https://github.com/Icebingk/nowcoder-quiz"
demo: "https://icebingk.github.io/nowcoder-quiz/"
stack:
  - JavaScript
  - HTML/CSS
  - Supabase
  - PostgreSQL
  - GitHub Pages
highlights:
  - "整理 764 道数字电路、Verilog 与 FPGA/CPLD 题，单页静态离线可用"
  - "本地优先存储 + 基线快照三方合并，解决多端登录互相覆盖进度"
  - "合并前自动落盘登录前恢复备份，支持 JSON 导出导入迁移"
excerpt: "面向数字 IC 与 FPGA 复习的 764 题静态刷题应用，重点设计了本地优先架构、三方基线安全合并算法与跨设备云同步机制。"
---

## 为什么做这个工具

备考数字 IC 和 FPGA 面试时，牛客网的专项知识题分散在不同网页里，断网打不开，也很难按“未做”“做错”“已收藏”集中二刷。另外，零散的 Verilog 和 SystemVerilog 笔记通常放在另一处，刷到错题时还要来回切窗口查资料。

这个项目把 764 道数字电路、Verilog 和 FPGA/CPLD 题目以及对应的知识点阅读资料整合到一个静态网页里，部署在 GitHub Pages 上，手机和电脑打开即用，不依赖自建应用服务器。

## 刷题交互与状态保持

相比把几百道题铺成长列表，单题视图更适合手机和碎片时间复习。前端围绕刷题动线做了几处细节处理：

- 过滤与续答：支持按分类、题型（选择 / 非选择）、完成状态（已做 / 未做 / 错题）和收藏组合筛选。刷新页面后自动恢复上次停留在哪一题、筛选条件和滚动位置；点击“重做”只清空当前这一题的判定，不跳回第一题。
- 代码排版：解析器自动识别题干和解析中的 Verilog / SystemVerilog / VHDL 代码段，渲染为等宽代码块，减少读硬件题时的排版错乱。
- 题库与资料联动：知识点文档支持正文全文搜索和自动目录跳转，题目中的知识点内链可以直接切到对应阅读章节。

## 本地优先架构与三方合并同步

刷题工具最怕两件事：网络一波动就把答题卡住，或者手机刚登录空账号时把电脑刷了半个月的进度直接覆盖掉。因此同步层采用了“本地优先 + 三方基线合并”策略：

1. 平时所有答题记录（`nowcoderQuizProgressV1`）、收藏（`nowcoderQuizFavoritesV1`）和界面状态都实时写进浏览器 `localStorage`，断网也能照常刷题。
2. 登录后通过 Supabase Auth（邮箱魔法链接）认证，云端只用一张 PostgreSQL 表按 `user_id` 存一份 JSONB 快照，并启用 Row Level Security（RLS）隔离不同用户数据。
3. 合并时同时读取三份数据：本机当前状态 `localMap`、云端状态 `remoteMap` 和上次成功同步时留下的基线快照 `baselineMap`。只在单端发生变化的键直接采纳变化端；如果两端都改了同一道题，则调用 `resolveProgressConflict`，按进度强度（`submitted = 2` 高于 `viewed = 1` 高于 `0`）保留进度更深的一侧，避免“仅看答案”或空状态覆盖已提交记录。

<p class="code-caption"><strong>index.html</strong> · 基于基线快照的三方合并与进度冲突消解</p>

```javascript
function progressStrength(value) {
  if (value?.submitted) return 2;
  if (value?.viewed) return 1;
  return 0;
}

function resolveProgressConflict(localValue, remoteValue) {
  return progressStrength(remoteValue) > progressStrength(localValue)
    ? remoteValue
    : localValue;
}

function mergeObjectMap(localMap, remoteMap, baselineMap, conflictResolver) {
  const result = {};
  const hasBaseline = baselineMap !== null;
  const keys = new Set([
    ...Object.keys(localMap),
    ...Object.keys(remoteMap),
    ...(hasBaseline ? Object.keys(baselineMap) : []),
  ]);

  keys.forEach((key) => {
    const localHas = Object.prototype.hasOwnProperty.call(localMap, key);
    const remoteHas = Object.prototype.hasOwnProperty.call(remoteMap, key);
    const baselineHas = hasBaseline && Object.prototype.hasOwnProperty.call(baselineMap, key);
    const localValue = localHas ? localMap[key] : undefined;
    const remoteValue = remoteHas ? remoteMap[key] : undefined;
    const baselineValue = baselineHas ? baselineMap[key] : undefined;

    if (!hasBaseline) {
      if (localHas && remoteHas) result[key] = conflictResolver(localValue, remoteValue);
      else if (localHas) result[key] = localValue;
      else if (remoteHas) result[key] = remoteValue;
      return;
    }

    const localChanged = localHas !== baselineHas || !sameValue(localValue, baselineValue);
    const remoteChanged = remoteHas !== baselineHas || !sameValue(remoteValue, baselineValue);

    if (!localChanged && remoteChanged) {
      if (remoteHas) result[key] = remoteValue;
    } else if (localChanged && !remoteChanged) {
      if (localHas) result[key] = localValue;
    } else if (!localChanged && !remoteChanged) {
      if (localHas) result[key] = localValue;
    } else if (localHas && remoteHas) {
      result[key] = sameValue(localValue, remoteValue)
        ? localValue
        : conflictResolver(localValue, remoteValue);
    } else if (localHas) result[key] = localValue;
    else if (remoteHas) result[key] = remoteValue;
  });

  return result;
}
```

## 容错备份与离线迁移

哪怕有合并算法，写回本地前依然可能遇到异常。所以在 `synchronize` 中，只要合并结果会改动本机数据，就先执行 `saveRecovery(localPayload)` 把登录前的原始进度保存成恢复快照；弹窗里提供一键“恢复登录前进度”按钮作为兜底。另外，未登录用户也可以用 JSON 导出/导入功能手动迁移本地记录。

<details class="code-fold">
<summary>展开查看：云端拉取、落盘恢复点与按需写回（index.html）</summary>
<div class="code-fold-body" markdown="1">

只有在云端记录确实落后于合并结果（`remoteChanged`）时才发起 `upsert`，并处理 SDK 多 CDN 回退加载与离线重连自动触发。

```javascript
async function synchronize(manual = false) {
  if (!client || !currentUser || syncing) return;
  syncing = true;
  const { data, error } = await client
    .from(TABLE_NAME)
    .select('payload,updated_at')
    .eq('user_id', currentUser.id)
    .maybeSingle();

  if (error) { syncing = false; return; }
  if (!data) { syncing = false; await uploadLocal(); return; }

  const localPayload = collectPayload();
  const mergedPayload = mergePayloads(localPayload, data.payload, readBaseline());
  const localChanged = !samePayloadValues(localPayload, mergedPayload);
  const remoteChanged = !samePayloadValues(data.payload, mergedPayload);

  if (localChanged) saveRecovery(localPayload);
  if (remoteChanged) {
    const { error: uploadError } = await client.from(TABLE_NAME).upsert(
      { user_id: currentUser.id, payload: mergedPayload, updated_at: mergedPayload.savedAt },
      { onConflict: 'user_id' },
    );
    if (uploadError) { syncing = false; return; }
  }

  syncing = false;
  saveBaseline(mergedPayload);
  if (localChanged) applyPayload(mergedPayload);
}
```

</div>
</details>

## 技术栈

JavaScript · HTML · CSS · GitHub Pages · Supabase Auth · PostgreSQL · JSONB · RLS · localStorage
