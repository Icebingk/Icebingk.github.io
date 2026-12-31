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
  - AD9238
  - HDMI
  - SPWM
highlights:
  - "集成三级流水线 tinyriscv 核，通过 RIB 总线挂载 ROM / RAM / Timer / GPIO"
  - "双通道 AD9238 + GPIO 实时采集，经级联像素管道在 HDMI 上双色叠加显示"
  - "同一顶层整合 SPWM 激励、死区延时控制与 Vivado ILA 片上抓波"
excerpt: "面向物理光学实验的 RISC-V 片上系统应用：将三级流水处理器、双路采样、SPWM 激励与 HDMI 实时双通道波形显示整合到同一 FPGA 工程。"
---

## 问题背景与软硬分工

这个项目用于全国大学生集成电路创新创业大赛，目标是在 FPGA 上构建一套面向物理光学实验的信号激励、采集与可视化平台。

实验场景同时包含两类节奏完全不同的任务：一类是控制流程、状态判别和串口下载调试，适合用软件灵活修改；另一类是持续高速的 ADC 采样、SPWM 脉冲生成和 60 Hz 视频像素流输出，要求严格逐拍定时。如果让处理器直接轮询搬运高速波形数据，很快会拖垮总线并造成画面撕裂。

因此系统按“处理器管控制，专用 RTL 管高速数据流”的原则划分：基于开源三级流水线 `tinyriscv` 搭建控制子系统，同时在顶层并列挂载双通道采集模块、级联 HDMI 波形显示管线和 SPWM 硬件发生器。

## 系统架构与信号流

系统内存在三个主要时钟域：50 MHz 系统主时钟 `sys_clk`（供处理器 SoC 和 SPWM 逻辑使用）、分频得到的低速/可调采样时钟 `adc_clk`（供两路采样与双端口 RAM 写端使用），以及 `video_pll` 生成的像素时钟 `video_clk` 和 5 倍串行时钟 `video_clk5x`（供显示管线与 `rgb2dvi_0` TMDS 发送核使用）。

视频链路采用逐级像素叠加架构，而不必在外部 DDR 中维护一整帧图像缓存：

1. `color_bar` 产生标准视频行场同步信号（`hs`、`vs`、`de`）和纯色底图。
2. `grid_display` 在底图上按像素坐标叠加示波器刻度网格。
3. `wav_display_m0` 把通道 0（外部 AD9238 采样数据）以红色（`24'hff0000`）叠加到网格上。
4. `wav_display_m1` 接在通道 0 下游，把通道 1（直接来自 RISC-V SoC 的 `gpio[12:5]` 8 位输出）以蓝色（`24'h0000ff`）叠加到同一画面，最后送入 `rgb2dvi_0` 输出 HDMI 差分信号。

把 RISC-V 的 `gpio[12:5]` 接到第二路波形通道是一个很实用的联调设计：不需要外接示波器，就能在 HDMI 屏幕上把处理器输出的控制/计算波形与外部 ADC 实测信号同屏比对。

## 关键实现与代码

### 1. 顶层多子系统互联

顶层 `top.v` 负责时钟分频、双路采样、级联波形显示、SPWM 激励生成以及 `tinyriscv_soc_top` 的统一例化，并把 `adc1_buf_data` 接入 `ila_0`，方便上板时用 Vivado ILA 核对处理器发出的实时数值。

<p class="code-caption"><strong>ad_hdmi/.../top.v</strong> · RISC-V SoC 与双路 ADC / HDMI / SPWM 顶层集成</p>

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

### 2. 参数化时钟分频与分段联调

物理光学实验的采样率低于板载晶振频率，直接用 PLL 很难分出超低频时钟。我们在 PLL 后串联可配置计数器 `ADC_CLK_Div`，用参数 `DIV_NUM` 灵活调整采样节拍和方波基准。

<p class="code-caption"><strong>ad_hdmi/.../ADC_CLK_Div.v</strong> · 可配置采样与测试方波分频器</p>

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
        if (!rst_n)                cnt <= 14'd0;
        else if (cnt == DIV_NUM-1) cnt <= 14'd0;
        else                       cnt <= cnt + 14'd1;
    end

    always @(posedge Clk or negedge rst_n) begin
        if (!rst_n)        Clk_Div <= 1'b0;
        else if (cnt == 0) Clk_Div <= ~Clk_Div;
    end
endmodule
```

<details class="code-fold">
<summary>展开查看：RISC-V SoC 处理器核与 RIB 总线互联（rtl/soc/tinyriscv_soc_top.v，基于开源 tinyriscv 集成）</summary>
<div class="code-fold-body" markdown="1">

处理器核通过 RIB（RISC-V Internal Bus）内部总线挂载指令和数据两个主端口，统一访问 ROM、RAM、Timer、UART 和 GPIO；同时监控通用寄存器 `regs[26]` 和 `regs[27]`，在板载 LED 上直接指示固件执行完成与校验状态。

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

## 调试顺序与工程注意点

整机联调按“显示链路 → 采样链路 → 处理器控制”三步推进：先确保 HDMI 彩条和网格稳定点亮，再喂入已知方波验证 `ad9238_sample` 采样缓存与纵坐标映射，最后烧录 RISC-V 程序观察通道 1 蓝色波形和 `over / succ` 状态灯。

有一处工程细节值得注意：`ADC_CLK_Div` 用逻辑寄存器输出分频时钟 `adc_clk`，在低频采样下可以跑通，但如果采样频率继续拉高，最好改用时钟使能脉冲（Clock Enable）配合主时钟域，或者使用 BUFGCE，减少时钟偏斜对建立和保持时间的影响。

## 技术栈

RISC-V · Verilog · FPGA · AD9238 · HDMI · SPWM · Vivado ILA · 软硬协同
