---
layout: project
title: "2024 电赛信号题"
order: 9
category: "嵌入式"
featured: false
status: "completed"
github: "https://github.com/Icebingk/lyk"
stack:
  - Python
  - C
  - 模拟电路
  - PCB
  - Keil
highlights:
  - "模拟前端、算法验证、嵌入式落地三层解耦"
  - "Python 前置验证处理算法，降低联调排查范围"
  - "保留电路、PCB、器件手册与嵌入式代码资料"
excerpt: "面向信号类硬件系统的软硬件协同实践，包含电路与 PCB 资料、嵌入式代码、Python 算法验证脚本和器件文档。"
---

## 项目背景

该仓库记录 **2024 年电子设计竞赛信号类赛题**的准备与实现过程。信号类题目通常同时涉及模拟前端、嵌入式控制和算法验证，因此项目采用“先分析信号链，再分模块实现，最后整机联调”的方式推进。

## 项目内容

- 根据赛题要求拆分信号输入、处理、控制与输出链路。
- 整理关键芯片的数据手册和接口资料，为供电、引脚连接及参数配置提供依据。
- 保存硬件设计与 PCB 相关文件，便于检查器件连接和后续修改。
- 使用 Python 对关键处理思路进行前置验证，先观察算法结果，再移植到受资源限制的硬件环境。
- 编写嵌入式代码并配合硬件联调，逐步确认单模块与整机行为。

## 实现思路

项目把问题分为三个层次。第一层是模拟与硬件条件，确认输入幅值、频率范围和器件工作状态；第二层是算法与数字处理，用 Python 快速验证计算过程；第三层是嵌入式落地，把算法、控制流程和外设通信放入实际硬件环境。这样可以避免在整机异常时同时怀疑所有环节。

## 仓库组织

公开仓库保留了 Python、C、汇编及项目资料。README 说明原始 Keil 工程体积较大，未全部上传，因此公开内容更适合作为竞赛过程归档，而不是可以直接一键复现的完整发布包。

## 核心代码节选

### 1. 调制信号过采样与 FIR 重构仿真

在硬件联调前，先用 Python 构造 40 MHz 载波与 2 MHz 调制波的乘积信号，对 125 MSPS 采样序列进行 8 倍零阶保持上采样，再通过 29 阶 FIR 低通滤波器（截止频率 100 MHz）重构模拟包络，同时结合 FFT 观察频谱分布。

<p class="code-caption"><strong>py验证/test.py</strong> · 过采样重构与 FIR 滤波前置验证</p>

```python
import numpy as np
from scipy.signal import firwin, lfilter

# 125 MHz 原始采样网格与 8 倍细化时间轴
t_list = np.arange(0, 0.00001, 1 / 125_000_000)
t_list2 = np.zeros(t_list.size * 8)
for i in range(t_list.size):
    for j in range(8):
        t_list2[i * 8 + j] = t_list[i] + (1 / 125_000_000) / 8 * j

# 40 MHz 载波 × 2 MHz 调制波，并进行 8 倍零阶保持
sample = np.sin(2 * np.pi * 40e6 * t_list) * np.sin(2 * np.pi * 2e6 * t_list + np.pi / 3)
sample2 = np.repeat(sample, 8)

# 29 阶 FIR 低通滤波重构波形 + 频域检查
fs = 125_000_000 * 8
cutoff = 100_000_000
b = firwin(numtaps=29, cutoff=cutoff, fs=fs, pass_zero=True)
filtered_data = lfilter(b, 1.0, sample2)
spectrum = np.fft.fft(sample)
```

### 2. 频谱读数换算总谐波失真（THD）

调试时将频谱仪测得的基波与 2~5 次谐波幅度（dB）换算为线性电压幅值，快速核算电路输出的失真度指标。

<p class="code-caption"><strong>py验证/thd_test.py</strong> · 基于谐波 dB 读数的 THD 核算</p>

```python
H1 = pow(10, -17.7 / 20)
H2 = pow(10, -33.7 / 20)
H3 = pow(10, -33.7 / 20)
H4 = pow(10, -33.7 / 20)
H5 = pow(10, -33.7 / 20)

THD = ((H2**2 + H3**2 + H4**2 + H5**2) ** 0.5) / H1
print(THD)
```

## 项目收获

这次实践强化了数据手册阅读、信号链分解和软硬件联合调试能力。相比只验证某段程序，竞赛更要求把算法结果、硬件电气条件和时间限制统一考虑，并通过文档归档保证团队能够快速共享当前状态。

## 技术栈

Python · C · Assembly · 模拟电路 · PCB · 数字信号处理 · Keil
