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
  - "围绕载波调幅、AM 调制度、多径时延与步进调频拆分模拟与数字链路"
  - "Python 125 MSPS 8 倍过采样 + 29 阶 FIR 低通重构前置验证"
  - "依据频谱仪 1–5 次谐波 dB 读数快速核算总谐波失真（THD）"
excerpt: "2024 电赛信号类赛题的软硬件协同实践，包含 AM 调制与多径时延方案拆解、Python 过采样滤波与 THD 核算脚本及电路资料。"
---

## 赛题要求与方案拆解

2024 年电赛信号类赛题要求产生可控的 AM 调制信号，并模拟多径传输中的幅值衰减、载波频移和相位/时延变化。这类题目同时牵扯模拟前端、数字控制和频域指标，联调时如果把所有环节绑在一起，很难分清失真来自电路、器件参数还是算法。

设计阶段我们按 6 项核心指标拆出独立的硬件和软件实现路径：

1. 载波幅值可调：采用数字电位器配合放大器，由 STM32 采集反馈电压闭环调节数字电位器阻值。
2. AM 调制度可调：由 FPGA 控制 DAC 输出调制波，通过改变调制波幅度直接控制调制度。
3. 多径时延与初相（30° 步进）：用鉴相器检测载波相位，据此控制延时电路实现固定时延与相位偏移。
4. 信号幅度衰减：通过可控放大器衰减支路实现。
5. 载波频率可调（1 MHz 步进）：采用文氏桥振荡结构配合数字电位器，由 STM32 闭环调节。
6. 失真度监控：用频谱仪读取基波与高次谐波幅度，通过脚本核算 THD。

## 前置仿真与实测核算代码

### 1. 过采样重构与 FIR 低通滤波验证

在直接调硬件滤波电路之前，先用 Python 对高速 DAC 重构过程建模：以 125 MSPS 生成 40 MHz 载波与 2 MHz 调制波的乘积信号，用 8 倍零阶保持模拟 DAC 台阶输出，再施加 29 阶 FIR 低通滤波器（截止频率 100 MHz）滤除镜像分量，并用 FFT 观察频谱干净程度，以此确认滤波器阶数与采样率余量是否够用。

<p class="code-caption"><strong>py验证/test.py</strong> · 125 MSPS 8 倍零阶保持与 29 阶 FIR 重构仿真</p>

```python
import numpy as np
from scipy.signal import firwin, lfilter

# 125 MHz 原始采样网格与 8 倍细化时间轴
t_list = np.arange(0, 0.00001, 1 / 125_000_000)
t_list2 = np.zeros(t_list.size * 8)
for i in range(t_list.size):
    for j in range(8):
        t_list2[i * 8 + j] = t_list[i] + (1 / 125_000_000) / 8 * j

# 40 MHz 载波 × 2 MHz 调制波，并进行 8 倍零阶保持模拟 DAC 输出
sample = np.sin(2 * np.pi * 40e6 * t_list) * np.sin(2 * np.pi * 2e6 * t_list + np.pi / 3)
sample2 = np.repeat(sample, 8)

# 29 阶 FIR 低通滤波重构波形 + 频域检查
fs = 125_000_000 * 8
cutoff = 100_000_000
b = firwin(numtaps=29, cutoff=cutoff, fs=fs, pass_zero=True)
filtered_data = lfilter(b, 1.0, sample2)
spectrum = np.fft.fft(sample)
```

### 2. 谐波失真度（THD）快速核算

现场用频谱仪调电路时，仪器读出的是各次谐波的 dB 幅度。我们写了一段简短的换算脚本，把基波（H1）与 2 到 5 次谐波（H2–H5）从 dB 转为线性电压幅值并计算 THD，每次换阻容值或调偏置后几秒钟就能确认是否达标。

<p class="code-caption"><strong>py验证/thd_test.py</strong> · 基于频谱仪谐波 dB 读数的 THD 核算</p>

```python
H1 = pow(10, -17.7 / 20)
H2 = pow(10, -33.7 / 20)
H3 = pow(10, -33.7 / 20)
H4 = pow(10, -33.7 / 20)
H5 = pow(10, -33.7 / 20)

THD = ((H2**2 + H3**2 + H4**2 + H5**2) ** 0.5) / H1
print(THD)
```

## 仓库归档范围

该仓库保存了赛题思路文档、关键芯片资料（含 AD9833 等模块测试代码）、硬件与 PCB 文件以及上述 Python 验证脚本。由于原始 Keil 工程体积较大未整体上传，这个仓库作为竞赛过程文档与算法验证归档保存。

## 技术栈

Python · C · Assembly · 模拟电路 · PCB · 数字信号处理 · Keil
