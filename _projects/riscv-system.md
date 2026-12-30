---
layout: project
title: "RISC-V 芯片系统应用"
order: 4
category: "FPGA"
featured: true
status: "completed"
github: ""
stack:
  - RISC-V
  - Verilog
  - FPGA
  - ADC/DAC
  - HDMI
highlights:
  - "三级流水线 RISC-V 处理器核二次开发与外设交互"
  - "自定义 ADC/DAC 高速采集与信号重构模块"
  - "采样数据缓存与 HDMI 波形显示完整链路"
excerpt: "面向物理光学实验的 RISC-V 嵌入式系统，将三级流水处理器、ADC/DAC 自定义模块与 HDMI 波形显示连接为完整链路。"
---

## 项目背景

该项目用于 **全国大学生集成电路创新创业大赛**，目标是把 RISC-V 处理器与自定义数字接口结合，构建面向物理光学实验的信号采集、处理和显示系统。项目重点不只是实现处理器，而是让处理器能够控制外设并完成实际应用任务。

## 系统架构

系统由简化 RISC-V 处理器核、ADC 采集模块、DAC 输出模块、数据缓存与 HDMI 显示链路组成。处理器负责流程控制和参数管理，自定义 RTL 模块承担连续、高速的数据搬运与时序生成。

完整数据路径为：**模拟信号 → ADC 采集 → FPGA 数据处理/缓存 → RISC-V 控制 → DAC 重构或 HDMI 波形显示**。

## 关键实现

### 三级流水处理器

在已有简化 RISC-V 核基础上进行二次开发，围绕取指、译码/执行和访存/回写的三级流水结构梳理数据通路与控制逻辑。重点处理指令执行、寄存器访问以及处理器与外设寄存器之间的交互。

### ADC/DAC 自定义模块

根据转换器接口时序设计采样和输出控制，使模拟信号能够进入数字系统并在处理后重构。接口逻辑与处理器控制分离，避免处理器逐拍参与高速数据传输。

### HDMI 波形显示

将采样数据转换为可显示的波形坐标，并按照 HDMI 视频时序输出。显示模块把抽象的采样结果变成可直接观察的图像，便于实验人员判断信号变化。

## 联调思路

联调按处理器、转换接口和显示链路分阶段进行。先验证固定测试数据能否正确显示，再接入 ADC 采样；先确认 DAC 或 HDMI 单链路，再验证处理器配置对数据路径的控制。分段替换测试数据可以快速判断问题属于控制路径还是高速数据路径。

## 核心代码节选

### 1. RISC-V SoC 与双通道 ADC / HDMI 顶层集成

系统顶层将基于 `tinyriscv` 集成的处理器子系统、双路 `ad9238_sample` 采样模块、双层 `wav_display`（红/蓝双通道实时波形叠加在网格背景上）、`rgb2dvi_0` HDMI 发送核以及 `wave / SPWM_Time` 激励控制链统一例化，其中 RISC-V 的 `gpio[12:5]` 直接映射到第二路采集通道以在屏幕上实时观测处理器侧数据，并接入 `ila_0` 用于板级在线抓波。

<p class="code-caption"><strong>ad_hdmi/.../top.v</strong> · RISC-V SoC + 双通道 ADC/HDMI 系统顶层互联</p>

```verilog
// 1) 参数化分频：从 PLL 输出分频生成 ADC 采样时钟与测试方波
ADC_CLK_Div #(.DIV_NUM(4000))  ADC_CLK_Div_inst    (.Clk(adc_clk_div), .rst_n(rst_n), .Clk_Div(adc_clk));
ADC_CLK_Div #(.DIV_NUM(10000)) Square_wave_Div_Inst(.Clk(sys_clk),     .rst_n(rst_n), .Clk_Div(square_wave));

// 2) 双通道采样：CH0 接外部 AD9238，CH1 接入 RISC-V GPIO[12:5] 实时数据
ad9238_sample ad9238_sample_m0 (
    .adc_clk(adc_clk), .rst(~rst_n), .adc_data(ad9238_data_ch0),
    .adc_buf_wr(adc0_buf_wr), .adc_buf_addr(adc0_buf_addr), .adc_buf_data(adc0_buf_data)
);
ad9238_sample ad9238_sample_m1 (
    .adc_clk(adc_clk), .rst(~rst_n), .adc_data({4'd0, gpio[12:5]}),
    .adc_buf_wr(adc1_buf_wr), .adc_buf_addr(adc1_buf_addr), .adc_buf_data(adc1_buf_data)
);

// 3) 级联叠加：网格底图 -> CH0 红色波形 -> CH1 蓝色波形 -> HDMI 输出
wav_display wav_display_m0 (
    .rst_n(rst_n), .pclk(video_clk), .wave_color(24'hff0000),
    .adc_clk(adc_clk), .adc_buf_wr(adc0_buf_wr), .adc_buf_addr(adc0_buf_addr), .adc_buf_data(adc0_buf_data),
    .i_hs(grid_hs), .i_vs(grid_vs), .i_de(grid_de), .i_data({grid_r, grid_g, grid_b}),
    .o_hs(wave0_hs), .o_vs(wave0_vs), .o_de(wave0_de), .o_data({wave0_r, wave0_g, wave0_b})
);
wav_display wav_display_m1 (
    .rst_n(rst_n), .pclk(video_clk), .wave_color(24'h0000ff),
    .adc_clk(adc_clk), .adc_buf_wr(adc1_buf_wr), .adc_buf_addr(adc1_buf_addr), .adc_buf_data(adc1_buf_data),
    .i_hs(wave0_hs), .i_vs(wave0_vs), .i_de(wave0_de), .i_data({wave0_r, wave0_g, wave0_b}),
    .o_hs(wave1_hs), .o_vs(wave1_vs), .o_de(wave1_de), .o_data({wave1_r, wave1_g, wave1_b})
);

// 4) SPWM 激励生成与带延时保护的互补控制信号
wave      wave_inst     (.iSys_clk(sys_clk), .iRst_n(rst_n), .ALI(ALI), .oSin_clk_out(oSin_clk_out));
SPWM_Time SPWM_Time_inst(.sys_clk(sys_clk),  .rst_n(rst_n),  .ALI(ALI), .CLI(CLI), .DLI(DLI));

// 5) 三级流水 RISC-V 处理器 SoC（支持 UART 串口下载调试与 GPIO 外设交互）
tinyriscv_soc_top tinyriscv_soc_top_inst (
    .clk(sys_clk), .rst(rst_n), .over(over), .succ(succ), .halted_ind(halted_ind),
    .uart_debug_pin(uart_debug_pin), .uart_tx_pin(uart_tx_pin), .uart_rx_pin(uart_rx_pin),
    .gpio(gpio)
);
```

### 2. 参数化时钟分频与激励模块

通过参数 `DIV_NUM` 灵活生成不同频率的采样时钟与方波基准，配合 `wave` 顶层组合三角波/正弦波时钟与比较器输出驱动脉冲。

<p class="code-caption"><strong>ad_hdmi/.../ADC_CLK_Div.v</strong> · 可配置分频器</p>

```verilog
module ADC_CLK_Div #(
    parameter DIV_NUM = 100
)(
    input      Clk,
    input      rst_n,
    output reg Clk_Div
);
    reg [13:0] cnt;

    always @(posedge Clk or negedge rst_n) begin
        if (!rst_n)               cnt <= 14'd0;
        else if (cnt == DIV_NUM-1) cnt <= 14'd0;
        else                      cnt <= cnt + 14'd1;
    end

    always @(posedge Clk or negedge rst_n) begin
        if (!rst_n)        Clk_Div <= 1'b0;
        else if (cnt == 0) Clk_Div <= ~Clk_Div;
    end
endmodule
```

<details class="code-fold">
<summary>展开查看：RISC-V SoC 处理器核与外设总线互联（rtl/soc/tinyriscv_soc_top.v，基于开源 tinyriscv 集成）</summary>
<div class="code-fold-body" markdown="1">

处理器核通过 RIB（RISC-V Internal Bus）内部总线分别挂载指令/数据主通道，连接片上 ROM、RAM、Timer、UART 与 GPIO 外设，并监测 `regs[26]` / `regs[27]` 输出运行完成与通过指示。

```verilog
tinyriscv u_tinyriscv (
    .clk             (clk),
    .rst             (rst),
    .rib_ex_addr_o   (m0_addr_i),
    .rib_ex_data_i   (m0_data_o),
    .rib_ex_data_o   (m0_data_i),
    .rib_ex_req_o    (m0_req_i),
    .rib_ex_we_o     (m0_we_i),
    .rib_pc_addr_o   (m1_addr_i),
    .rib_pc_data_i   (m1_data_o),
    .rib_hold_flag_i (rib_hold_flag_o),
    .int_i           (int_flag)
);

rom   u_rom   (.clk(clk), .rst(rst), .we_i(s0_we_o), .addr_i(s0_addr_o), .data_i(s0_data_o), .data_o(s0_data_i));
ram   u_ram   (.clk(clk), .rst(rst), .we_i(s1_we_o), .addr_i(s1_addr_o), .data_i(s1_data_o), .data_o(s1_data_i));
timer timer_0 (.clk(clk), .rst(rst), .data_i(s2_data_o), .addr_i(s2_addr_o), .we_i(s2_we_o), .data_o(s2_data_i), .int_sig_o(timer0_int));
```

</div>
</details>

## 项目收获

项目让我理解了处理器核与专用 IP 的分工：处理器适合复杂控制，自定义硬件适合稳定、并行和时间敏感的任务。系统级设计需要同时处理地址映射、接口时序、数据带宽和可观察性，而不能只关注单个模块的功能。

## 技术栈

RISC-V · Verilog · FPGA · ADC · DAC · HDMI · 流水线 · 自定义 IP · 软硬件协同
