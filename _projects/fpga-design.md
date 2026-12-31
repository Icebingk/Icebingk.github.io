---
layout: project
title: "FPGA 程序设计"
order: 8
category: "FPGA"
featured: false
status: "active"
github: "https://github.com/Icebingk/FPGA_design"
stack:
  - FPGA
  - Verilog
  - VHDL
  - RISC-V
  - Vivado
highlights:
  - "按功能拆分为独立 Vivado 工程，隔离时钟约束与 IP 配置"
  - "双端口 RAM 跨越 ADC 与 HDMI 像素时钟域，实现光电门触发波形叠加"
  - "双 ROM 载波比较生成 SPWM，并用 10 级移位寄存器构造互补死区"
excerpt: "FPGA 模块与数字设计实验集合，重点整理光电门触发的双时钟域 HDMI 波形叠加、SPWM 载波比较与死区时序、多路时钟及 RISC-V 软核练习。"
---

## 仓库定位与目录组织

这是一个围绕 FPGA 程序设计竞赛与日常数字实验整理的模块仓库，不是单一成品系统。每个主题（`Clock_12`、`RISC-V`、`ad_hdmi`）各自保留独立的 Vivado 工程目录，防止不同实验的引脚约束（XDC）、PLL 参数和 IP 核版本互相干扰。

仓内同时包含 Verilog 和 VHDL 两类练习代码，核心自研模块集中在 `ad_hdmi` 的采集显示与 SPWM 激励部分，它们也是后续 RISC-V 光学实验系统的前置验证模块。

## 核心模块拆解

### 1. 光电门触发的双时钟域 HDMI 波形叠加

在 `ad_hdmi` 实验中，外部传感器信号经过 ADC 采样，需要实时画在 HDMI 显示器的指定窗口内，并且只在光电门有效时保留采样幅值。这里有两个具体问题：ADC 采样时钟 `adc_clk` 与 HDMI 像素时钟 `pclk` 完全异步；像素按行从左到右逐点扫描，每扫一行都需要按横坐标 `pos_x` 快速读出对应的幅值。

`Photogate_judge` 用一块真双端口 RAM（`dpram2048x8`）解决跨时钟域问题：

- 写端（`adc_clk` 域）：循环递增 `0 ~ 1279` 写地址；当外部触发信号 `Photogate_judge` 为高时写入 8 位采样值 `adc_data`，否则写 0，使未触发区间在屏幕上归零。
- 读端（`pclk` 域）：通过 `timing_gen_xy` 计算当前像素的 `(pos_x, pos_y)` 坐标，限定显示窗口为 `(9, 9)` 到 `(1018, 308)`。像素落入窗口且 `pos_de` 有效时递增读地址，将读出的 8 位幅值 `q` 与纵向基准 `287 - pos_y` 比较，满足条件就替换为波形颜色 `wave_color`，否则透传底图。

<p class="code-caption"><strong>ad_hdmi/.../Photogate_judge.v</strong> · 双端口 RAM 跨时钟域缓存与窗口波形叠加</p>

```verilog
// 1) ADC 时钟域：光电门使能控制采样写入，地址在 0~1279 循环
always @(posedge adc_clk or negedge rst_n) begin
    if (!rst_n)
        adc_buf_addr <= 11'b0;
    else if (adc_buf_addr == 11'd1279)
        adc_buf_addr <= 11'b0;
    else
        adc_buf_addr <= adc_buf_addr + 11'b1;
end

always @(posedge adc_clk or negedge rst_n) begin
    if (!rst_n)
        adc_buf_data <= 8'd0;
    else if (Photogate_judge)
        adc_buf_data <= adc_data;
    else
        adc_buf_data <= 8'd0;
end

// 2) 双端口 RAM 跨越 adc_clk 与像素时钟 pclk
dpram2048x8 buffer (
    .clka  (adc_clk),
    .ena   (1'b1),
    .wea   (1'b1),
    .addra (adc_buf_addr[10:0]),
    .dina  (adc_buf_data),
    .clkb  (pclk),
    .enb   (1'b1),
    .addrb (rdaddress),
    .doutb (q)
);

// 3) 视频像素域：在 (9,9)~(1018,308) 窗口内按纵坐标叠加波形色
always @(posedge pclk) begin
    if (pos_y >= 12'd9 && pos_y <= 12'd308 && pos_x >= 12'd9 && pos_x <= 12'd1018)
        region_active <= 1'b1;
    else
        region_active <= 1'b0;
end

always @(posedge pclk) begin
    if (region_active == 1'b1 && (12'd287 - pos_y <= {4'd0, q}))
        v_data <= wave_color;
    else
        v_data <= pos_data;
end
```

### 2. 双 ROM 载波比较与 SPWM 死区保护

驱动电力电子或光学调制器件时，需要把正弦调制波与高频三角载波比较得到 SPWM 脉冲，并为互补桥臂插入死区时间，防止上下管直通。

`wave_comparator` 用两个独立时钟分别驱动 100 点三角波表（`rom_tri`）和 1000 点正弦波表（`rom_sin`），改变两个时钟频率就能直接调节载波比与输出基频，比较器组合输出原始 SPWM 信号 `oComparator`。下游的 `SPWM_Time` 用 10 级移位寄存器把原始脉冲 `ALI` 延迟 10 个系统时钟得到 `CLI`，再配合 4 位计数器在关断边沿后生成带保护间隔的互补输出 `DLI`。

<p class="code-caption"><strong>ad_hdmi/.../wave_comparator.v</strong> · 三角波与正弦波双 ROM 比较器</p>

```verilog
module wave_comparator(
    input  iCLK_tri,
    input  iCLK_sin,
    input  iRST_n,
    output oComparator
);
    wire [11:0] Read_tri_data, Read_sin_data;
    reg  [7:0]  Read_tri_addr;
    reg  [15:0] Read_sin_addr;

    always @(posedge iCLK_tri or negedge iRST_n) begin
        if (!iRST_n)                     Read_tri_addr <= 0;
        else if (Read_tri_addr == 7'd99) Read_tri_addr <= 0;
        else                             Read_tri_addr <= Read_tri_addr + 1;
    end

    always @(posedge iCLK_sin or negedge iRST_n) begin
        if (!iRST_n)                       Read_sin_addr <= 0;
        else if (Read_sin_addr == 15'd999) Read_sin_addr <= 0;
        else                               Read_sin_addr <= Read_sin_addr + 1;
    end

    rom_tri rom_ip1 (.clka(iCLK_tri), .addra(Read_tri_addr), .douta(Read_tri_data));
    rom_sin rom_ip2 (.clka(iCLK_sin), .addra(Read_sin_addr), .douta(Read_sin_data));

    assign oComparator = (Read_tri_data < Read_sin_data) ? 1'b1 : 1'b0;
endmodule
```

<details class="code-fold">
<summary>展开查看：SPWM 10 拍移位延时与互补死区逻辑（ad_hdmi/.../SPWM_Time.v）</summary>
<div class="code-fold-body" markdown="1">

利用 10 位移位寄存器生成延时脉冲 `CLI`，当 `CLI` 变低且计数归零时拉高 `DLI`，原始脉冲 `ALI` 再次拉高时立即关断 `DLI`，保证两路信号不同时为高。

```verilog
always @(posedge sys_clk or negedge rst_n) begin
    if (!rst_n)
        Time_Delay_r <= 10'd0;
    else
        Time_Delay_r <= {Time_Delay_r[8:0], ALI};
end
assign CLI = Time_Delay_r[9];

always @(posedge sys_clk or negedge rst_n) begin
    if (!rst_n)
        DLI_R <= 1'b0;
    else if (!CLI && cnt == 4'd0)
        DLI_R <= 1'b1;
    else if (ALI)
        DLI_R <= 1'b0;
end
```

</div>
</details>

### 3. 其他实验目录

- `Clock_12`：包含状态机计数与多模式控制练习（`game_count.v`），用来熟悉多模式切换、边沿单次触发（`set_onces`）和组合告警灯逻辑。
- `RISC-V`：存放开源 `tinyriscv` 与 `cpu_prj` 源码对比及 `rvseed` 分步教学工程，作为后续 SoC 集成的实验沙箱。

## 当前状态与说明

仓库目前以实验工程目录和 RTL 源码归档为主，部分子工程的 README 仍较简略。后续计划把各模块的仿真波形截图与板级现象陆续补齐。

## 技术栈

FPGA · Verilog · VHDL · RISC-V · AD9238 · HDMI · SPWM · Xilinx Vivado
