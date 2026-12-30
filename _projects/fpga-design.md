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
  - "Clock_12 多路时钟管理与分频同步设计"
  - "RISC-V 软核数据通路与外设连接练习"
  - "AD_HDMI 采样缓存与显示链路集成工程"
excerpt: "FPGA 模块与数字设计实验集合，覆盖多路时钟管理、RISC-V 软核探索、ADC 采集及 HDMI 显示等独立工程。"
---

## 项目定位

这是用于 **FPGA 程序设计大赛和数字设计实验**的综合仓库，不是单一成品系统。仓库按照功能保存多个相互独立的工程，用于练习从 RTL 编写、接口连接到板级验证的完整过程。

## 已整理模块

### Clock_12：多路时钟实验

围绕 12 路时钟管理与分频展开。该部分重点处理输入时钟、分频计数、输出使能与多路输出之间的关系，用于建立同步时序设计和时钟资源管理的基础。

### RISC-V：处理器软核探索

围绕 RISC-V 指令集和 FPGA 软核进行学习与实现，关注处理器数据通路、控制逻辑以及自定义外设与处理器之间的连接方式。它为后续的 RISC-V 芯片系统项目提供了模块化实验基础。

### AD_HDMI：采集与显示链路

目标是把 ADC 采集数据送入 FPGA，再通过 HDMI 显示链路输出。该工程涉及采样数据接收、缓存、显示时序和模块间数据衔接，是从单一 RTL 模块走向系统集成的练习。

## 工程方法

- 按功能建立独立目录，避免不同实验的约束文件和工程配置互相污染。
- 将时钟、复位、采集、缓存与显示划分为独立模块，便于单独仿真和逐级联调。
- 先验证接口时序和基本数据通路，再进行完整工程集成。
- 同时保留 VHDL 与 Verilog 相关练习，用于比较两种 HDL 的描述方式。

## 当前状态

公开仓库目前主要保存工程目录和设计文件，README 仍较简略。因此，这个页面只按现有目录说明已开展的方向，不把它描述为已经完成统一验收的单一系统。后续仍会继续补充模块说明、仿真结果与板级现象记录。

## 核心代码节选

### 1. 双时钟域采样缓存与 HDMI 波形叠加

在 `AD_HDMI` 工程中，ADC 采样侧运行在 `adc_clk` 时钟域，显示侧运行在 HDMI 像素时钟 `pclk` 域。模块用双端口 RAM（`dpram2048x8`）跨越两个时钟域，当光电门触发有效时写入采样值，并在屏幕 `(9, 9) ~ (1018, 308)` 区域实时按像素坐标叠加波形颜色。

<p class="code-caption"><strong>ad_hdmi/.../Photogate_judge.v</strong> · 双时钟域波形缓存与像素叠加</p>

```verilog
// 1) ADC 时钟域：根据触发使能将 8-bit 采样数据写入循环地址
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

// 2) 双端口 RAM 跨时钟域桥接 adc_clk 与视频像素时钟 pclk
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

// 3) 视频时钟域：在有效显示窗口内对比纵坐标与幅值，叠加波形色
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

### 2. 双 ROM 载波比较生成 SPWM

通过独立时钟分别查表读取三角波载波（`rom_tri`）与正弦波调制波（`rom_sin`），在组合比较器中实时产生 SPWM 脉冲输出。

<p class="code-caption"><strong>ad_hdmi/.../wave_comparator.v</strong> · 三角波与正弦波 ROM 比较器</p>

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
<summary>展开查看：SPWM 移位延时与互补死区时序（ad_hdmi/.../SPWM_Time.v）</summary>
<div class="code-fold-body" markdown="1">

利用 10 级移位寄存器对输入脉冲 `ALI` 产生固定延时输出 `CLI`，并结合计数器在下降沿后插入保护间隔生成互补控制信号 `DLI`。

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

## 技术栈

FPGA · Verilog · VHDL · RISC-V · ADC · HDMI · Xilinx Vivado
