---
layout: project
title: "基于串口的全流程 IC 设计"
order: 1
category: "数字 IC"
featured: true
status: "completed"
github: ""
stack:
  - Verilog
  - Design Compiler
  - IC Compiler
  - STA
  - DRC/LVS
highlights:
  - "RTL → GDSII 完整数字 IC 前后端流程"
  - "115200 bps UART · 64-Byte FIFO 缓冲"
  - "Clock Skew 0.09 ns · 0.23 mW · DRC/LVS 0 错"
excerpt: "独立完成带 64-Byte FIFO、115200 bps UART 的 RTL 到 GDSII 流程，覆盖综合、布局布线、CTS、时序与 DRC/LVS 签核。"
---

## 项目目标

独立完成一颗串口通信芯片从 **RTL 设计到 GDSII 版图**的数字 IC 实现流程。功能核心是 115200 bps UART 收发，并通过 64-Byte FIFO 缓冲数据。项目不仅要求逻辑功能正确，还要经过综合、布局布线、时钟树、时序分析和物理验证。

## 前端设计

UART 模块负责串行数据的起始位、数据位和停止位处理，发送与接收路径通过 FIFO 解耦上层读写速度和串行接口速率。RTL 阶段重点检查波特率计数、采样时刻、状态机跳转、FIFO 满空边界以及复位后的初始状态。

使用 Design Compiler 进行逻辑综合，并在拓扑模式下加入物理约束，使综合阶段能够更接近后端连线和布局条件。综合结果作为后续物理实现的网表输入。

## 后端实现

- 完成 floorplan、标准单元布局与布线流程。
- 在 M5/M6 构建双层电源网格，为标准单元提供稳定的电源分布。
- 构建三级缓冲平衡时钟树，控制时钟插入延迟与分支差异。
- 根据建立和保持时间报告进行增量优化，处理关键路径与短路径问题。
- 完成 DRC 和 LVS 检查，确认几何规则与网表连接一致后导出 GDSII。

## 签核结果

| 指标 | 结果 |
| --- | ---: |
| UART 速率 | 115200 bps |
| FIFO 深度 | 64 Byte |
| 全局时钟偏差 | 0.09 ns |
| Setup 余量 | +9.77 ns |
| Hold 余量 | +0.046 ns |
| 功耗 | 0.23 mW |
| DRC / LVS | 0 错误 |

这些数据来自该项目已有记录。正余量表示在对应约束下没有建立或保持时间违例；DRC/LVS 零错误表示版图通过当前规则文件和网表的一致性检查。

## 前端核心 RTL 节选

> 注：后端综合脚本、物理实现数据库及版图签核文件存放在独立 EDA 虚拟机环境中，本页展示已归档的前端可综合 RTL 核心实现。

### 1. 64-Byte 双环形缓冲区与 `valid/ready` 封装

顶层 `uart` 模块通过独立的 64-Byte 接收/发送环形缓冲将上层读写速率与 115200 bps 串行波特率解耦，并采用 `IDLE / SEND_DATA` 状态机按 `uart_tx_ready` 握手逐字节送入发送内核。

<p class="code-caption"><strong>src/uart.v</strong> · 64-Byte RX/TX 缓冲管理与发送状态机</p>

```verilog
parameter CLK_FREQ       = 50_000_000;
parameter RX_BUFFER_SIZE = 64;
parameter TX_BUFFER_SIZE = 64;

reg [7:0] rx_buffer[0:RX_BUFFER_SIZE-1];
reg [5:0] rx_wr_ptr, rx_rd_ptr;

reg [7:0] tx_buffer[0:TX_BUFFER_SIZE-1];
reg [5:0] tx_wr_ptr, tx_rd_ptr;

// 环形缓冲区空/满标志与外部 valid/ready 接口
wire rx_buffer_empty = (rx_wr_ptr == rx_rd_ptr);
wire rx_buffer_full  = ((rx_wr_ptr + 1'b1) == rx_rd_ptr) ||
                       ((rx_wr_ptr == RX_BUFFER_SIZE-1) && (rx_rd_ptr == 0));

wire tx_buffer_empty = (tx_wr_ptr == tx_rd_ptr);
wire tx_buffer_full  = ((tx_wr_ptr + 1'b1) == tx_rd_ptr) ||
                       ((tx_wr_ptr == TX_BUFFER_SIZE-1) && (tx_rd_ptr == 0));

assign rx_data_out = rx_buffer[rx_rd_ptr];
assign rx_valid    = !rx_buffer_empty;
assign tx_ready    = !tx_buffer_full;

// 发送数据出队与握手控制
always @(posedge sys_clk or negedge rst_n) begin
    if (!rst_n) begin
        uart_tx_data  <= 8'h00;
        uart_tx_valid <= 1'b0;
    end else if (current_state == SEND_DATA) begin
        if (uart_tx_ready && !uart_tx_valid && !tx_buffer_empty) begin
            uart_tx_data  <= tx_buffer[tx_rd_ptr];
            uart_tx_valid <= 1'b1;
        end else if (uart_tx_valid) begin
            uart_tx_valid <= 1'b0;
        end
    end else begin
        uart_tx_valid <= 1'b0;
    end
end
```

### 2. 串口接收状态机与波特率中点采样

`uart_rx` 先用两级触发器（`rx_r1`、`rx_r2`）同步外部异步串口线并捕获起始位下降沿，再在 `IDLE / START / DATA / CHECK` 四状态独热码状态机中于每 bit 周期的中点（`MAX_1bit >> 1`）采样数据，同时支持可配置奇偶校验。

<p class="code-caption"><strong>src/uart_rx.v</strong> · 两级同步、独热码状态机与中点采样</p>

```verilog
localparam IDLE  = 4'b0001,
           START = 4'b0010,
           DATA  = 4'b0100,
           CHECK = 4'b1000;

// 两级同步器捕获起始位下降沿，降低亚稳态与毛刺误触发风险
always @(posedge sys_clk or negedge rst_n) begin
    if (!rst_n) begin
        rx_r1 <= 1'b1;
        rx_r2 <= 1'b1;
    end else begin
        rx_r1 <= rx;
        rx_r2 <= rx_r1;
    end
end
assign rx_nege = ~rx_r1 && rx_r2;

// 波特率中点采样每个数据位与可选校验位
always @(posedge sys_clk or negedge rst_n) begin
    if (!rst_n)
        rx_temp <= 8'd0;
    else if (cstate == DATA && cnt_baud == (MAX_1bit >> 1))
        rx_temp[cnt_bit] <= rx_r1;
end

assign check_val   = (CHECK_BIT == "Odd") ? ~^rx_temp : ^rx_temp;
assign rx_data_vld = (CHECK_BIT == "None")
                     ? DATA_IDLE
                     : (CHECK_IDLE && (check_val == rx_check));
assign rx_data     = rx_data_vld ? rx_temp : 8'd0;
```

<details class="code-fold">
<summary>展开查看：UART 发送内核五状态独热码 FSM（src/uart_tx.v）</summary>
<div class="code-fold-body" markdown="1">

发送端按 `IDLE → START → DATA → (CHECK) → STOP` 五状态独热码依次输出起始位、8 位数据、可选奇偶校验位与停止位，空闲态拉高 `tx_data_ready` 响应下一次发送请求。

```verilog
localparam IDLE  = 5'b00001,
           START = 5'b00010,
           DATA  = 5'b00100,
           CHECK = 5'b01000,
           STOP  = 5'b10000;

assign check_val     = (CHECK_BIT == "Odd") ? ~^tx_data_r : ^tx_data_r;
assign tx_data_ready = (cstate == IDLE);

always @(*) begin
    case (cstate)
        IDLE:  tx = 1'b1;
        START: tx = 1'b0;
        DATA:  tx = tx_data_r[cnt_bit];
        CHECK: tx = check_val;
        STOP:  tx = 1'b1;
        default: tx = 1'b1;
    endcase
end
```

</div>
</details>

## 项目收获

项目把 RTL 编码、约束、综合和物理实现连接为一条完整流程。前端结构会直接影响面积、功耗和时序，后端问题也可能要求回到 RTL 或约束重新分析。相比只观察功能仿真，完整芯片实现更强调约束可信、报告可解释和每个阶段结果可交接。

## 技术栈

Verilog · UART · FIFO · Design Compiler · IC Compiler · STA · CTS · DRC · LVS · GDSII
