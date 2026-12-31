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
  - "50 MHz 系统时钟下实现 115200 bps UART 与 64 Byte 环形缓冲"
  - "两级同步、独热码状态机与波特率中点采样降低误码风险"
  - "完成 DC 拓扑综合、ICC 布局布线、CTS、STA 与 DRC/LVS 签核"
excerpt: "从可综合 RTL 到 GDSII 版图的串口芯片实现，涵盖 64 Byte 环形缓冲、异步输入同步与中点采样、拓扑综合和物理签核。"
---

## 设计目标与边界

这个项目实现一颗 115200 bps 的串口通信芯片，完整走通从 RTL 编码到 GDSII 版图导出的数字 IC 流程。系统主时钟为 50 MHz，内部集成 64 Byte 接收与发送环形缓冲区，对外提供 `valid / ready` 握手机制。

串口通信的难点在于异步输入采样和上下游速率差。外部 `rx` 信号与本地 50 MHz 时钟不同源，直接采样容易引入亚稳态；上层逻辑的读写节拍远高于 115200 bps 串行速率，需要缓冲层把两侧解耦。

## 前端架构与关键电路

整颗模块分为三层：顶层回环测试包装 `top`、缓冲与握手封装 `uart`，以及收发内核 `uart_rx` 和 `uart_tx`。

### 环形缓冲区与速率解耦

`uart` 模块分别维护 64 Byte 的接收数组 `rx_buffer` 和发送数组 `tx_buffer`，用 6 位读/写指针管理队头和队尾。当写指针的下一位置等于读指针时判定为满，因此实际可用深度为 63 Byte，换来的是无额外计数器的轻量满空逻辑。

对外输出直接将 `rx_buffer[rx_rd_ptr]` 接到 `rx_data_out`，以 `!rx_buffer_empty` 作为 `rx_valid`。发送侧通过两状态机（`IDLE` 和 `SEND_DATA`）监测发送缓冲是否非空，只在 `uart_tx_ready` 拉高且当前没有挂起发送脉冲时出队一个字节，避免重复采样同一数据。

<p class="code-caption"><strong>src/uart.v</strong> · 64 Byte 环形缓冲管理与发送握手</p>

```verilog
parameter CLK_FREQ       = 50_000_000;
parameter RX_BUFFER_SIZE = 64;
parameter TX_BUFFER_SIZE = 64;

reg [7:0] rx_buffer[0:RX_BUFFER_SIZE-1];
reg [5:0] rx_wr_ptr, rx_rd_ptr;

reg [7:0] tx_buffer[0:TX_BUFFER_SIZE-1];
reg [5:0] tx_wr_ptr, tx_rd_ptr;

wire rx_buffer_empty = (rx_wr_ptr == rx_rd_ptr);
wire rx_buffer_full  = ((rx_wr_ptr + 1'b1) == rx_rd_ptr) ||
                       ((rx_wr_ptr == RX_BUFFER_SIZE-1) && (rx_rd_ptr == 0));

wire tx_buffer_empty = (tx_wr_ptr == tx_rd_ptr);
wire tx_buffer_full  = ((tx_wr_ptr + 1'b1) == tx_rd_ptr) ||
                       ((tx_wr_ptr == TX_BUFFER_SIZE-1) && (tx_rd_ptr == 0));

assign rx_data_out = rx_buffer[rx_rd_ptr];
assign rx_valid    = !rx_buffer_empty;
assign tx_ready    = !tx_buffer_full;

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

### 异步输入同步与中点采样

`uart_rx` 先让外部 `rx` 经过两级寄存器 `rx_r1` 和 `rx_r2`，用 `~rx_r1 && rx_r2` 识别起始位下降沿。这样把异步边沿同步到 50 MHz 域，同时滤掉单拍窄毛刺。

50 MHz 对应 115200 bps 的单 bit 周期 `MAX_1bit` 为 434 个时钟周期。接收状态机采用 4 状态独热码（`IDLE`、`START`、`DATA`、`CHECK`），在每个数据位计数到 `MAX_1bit >> 1`（即第 217 拍，码元正中）时锁存 `rx_r1`。中点采样留出接近半个码元的容错窗口，能吸收收发双方的时钟频偏。校验位通过参数 `CHECK_BIT` 在编译期切换无校验、奇校验或偶校验。

<p class="code-caption"><strong>src/uart_rx.v</strong> · 两级同步、独热码状态机与波特率中点采样</p>

```verilog
localparam IDLE  = 4'b0001,
           START = 4'b0010,
           DATA  = 4'b0100,
           CHECK = 4'b1000;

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
<summary>展开查看：发送内核五状态独热码 FSM（src/uart_tx.v）</summary>
<div class="code-fold-body" markdown="1">

`uart_tx` 用 5 状态独热码按 `IDLE → START → DATA → (CHECK) → STOP` 顺序输出串行帧。在 `IDLE` 态拉高 `tx_data_ready` 通知上游写入下一字节，进入发送后将待发数据锁存到 `tx_data_r`，防止帧发送中途数据变化。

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

### 顶层回环验证逻辑

上板与仿真测试使用的 `top` 模块构造了混合激励：定时按 1 秒间隔发送字符串 `helloworld`，同时监听 `rx_valid`，一旦收到上位机回传字节，就优先把接收数据回显出去，以此同时验证全双工收发和缓冲区排队行为。

## 综合与后端物理实现

前端仿真通过后，使用 Design Compiler 在拓扑模式下做逻辑综合。相比纯线负载模型，拓扑模式在综合阶段就引入粗略布局信息，能提前暴露长连线造成的时序瓶颈。

网表进入 IC Compiler 后，按以下顺序收敛版图：

1. 规划芯片面积与 IO 引脚位置，在 M5 和 M6 金属层搭建双层电源网格，保证标准单元供电均匀。
2. 完成标准单元布局后执行时钟树综合（CTS），用三级缓冲平衡时钟网络，把全局时钟偏差压低到 0.09 ns。
3. 绕线后针对建立时间和保持时间报告做增量优化，修复短路径保持违例。
4. 跑完 DRC 几何规则检查和 LVS 网表一致性核对，清零报错后导出 GDSII。

> 说明：后端脚本、综合库与版图数据库存放在独立的 EDA 虚拟机环境中，本页只归档前端可综合 RTL 和已记录的签核数据。

## 签核数据与局限

| 指标 | 结果 |
| --- | ---: |
| 系统时钟 / 波特率 | 50 MHz / 115200 bps |
| 缓冲结构 | 64 Byte RX + 64 Byte TX 环形数组 |
| 全局时钟偏差 | 0.09 ns |
| Setup 余量 | +9.77 ns |
| Hold 余量 | +0.046 ns |
| 总功耗 | 0.23 mW |
| DRC / LVS | 0 错误 |

从电路结构看，当前实现有两点可以继续优化：64 Byte 缓冲区用寄存器数组实现，面积随深度线性增长，如果要扩展到 1 KB 以上，应该替换为片上 SRAM 宏；另外 `uart_rx` 在 `DATA` 态结束后直接返回 `IDLE`，没有单独检查停止位是否为高电平，后续增加帧错误标志位（Framing Error）会更严谨。

## 技术栈

Verilog · UART · FIFO · Design Compiler · IC Compiler · STA · CTS · DRC · LVS · GDSII
