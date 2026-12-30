---
layout: project
title: "2025 全国电子设计大赛"
order: 5
category: "嵌入式"
featured: true
status: "completed"
github: "https://github.com/Icebingk/National_Electronic_Competition"
stars: 2
stack:
  - FPGA
  - Verilog
  - STM32
  - FIR
  - SPI/IIC/UART
highlights:
  - "FPGA 高速并行通路 + STM32 控制通信混合架构"
  - "AD9226 / DA9764 与异步 FIFO 跨时钟域传输"
  - "10 MHz FIR 低通滤波及可复用外设 IP 模块库"
excerpt: "FPGA、STM32 与 TI 器件协同的信号链工程，覆盖高速 AD/DA、异步 FIFO 跨时钟域、FIR、SPI/IIC/UART 和基础外设模块。"
---

## 项目背景

该项目是 **2025 年全国大学生电子设计竞赛**的系统化准备与参赛仓库。项目使用 FPGA 处理高速并行数据，STM32 承担控制与外设通信，并配合 TI 与射频相关器件搭建完整信号链。仓库不仅保存最终使用的模块，也积累了可复用的基础 IP、驱动程序、脚本和调试资料。

## 系统分工

### FPGA 数据通路

- **AD9226 并行采集：** 接收 ADC 数据，并通过 FIFO 完成采样侧与处理侧之间的跨时钟域传输。
- **DA9764 并行输出：** 将处理后的数据送往 DAC；默认工程还保留正弦 DDS 输出模式，便于脱离前级输入检查输出链路。
- **FIR 低通滤波：** 设计截止频率为 10 MHz 的滤波模块，并使用 Python 生成系数，减少手工换算错误。
- **FIFO 与复位：** 使用异步 FIFO 隔离不同时钟域，复位采用异步置位、同步释放的处理方式。

### 通信与控制

- FPGA 端实现 SPI 主机、从机及配置/测试模块，仓库记录了包含片选异常在内的 7 种测试模式。
- STM32 F4/F7 工程负责 SPI 联调与控制验证。
- IIC 模块用于连接外部器件，其中包含 QN8027 FM 芯片相关驱动资料。
- UART 模块支持全双工字符串收发，用于 FPGA 与 MCU 之间的基础通信验证。

### 可复用基础模块

仓库还整理了定时器、蜂鸣器、按键边沿检测、呼吸灯、LED、八位数码管、SRAM 控制、动态时钟配置等模块，以及 ModelSim、Vivado 和辅助脚本目录。这些模块使竞赛期间可以优先复用已验证组件，把时间集中在题目特定的数据链路上。

## 验证方法

验证遵循“单模块—接口回环—整机链路”的顺序。先用独立测试工程确认 SPI、UART、FIFO 和 FIR 等模块，再联调 ADC、处理和 DAC 数据通路；出现问题时，通过已知波形或 DDS 数据替换上游输入，判断异常位于采集端、处理端还是输出端。

## 核心代码节选

### 1. 参数化流水线 FIR 滤波器

为匹配乘法器 IP 核的固有延迟（`MULT_LATENCY = 3`），模块在累加链旁维护了一条同步的 `valid_pipe` 移位流水线；上电后先自动从 `coeffs_rom` 装载全部抽头系数，再按有效节拍完成移位、乘加与定点截位输出。

<p class="code-caption"><strong>FPGA/DSP/src/FIR.v</strong> · 参数化多抽头 FIR 核心流水线</p>

```verilog
module FIR #(
    parameter DATA_WIDTH   = 12,
    parameter COEFF_WIDTH  = 32,
    parameter TAPS         = 12,
    parameter OUTPUT_WIDTH = DATA_WIDTH + COEFF_WIDTH,
    parameter MULT_LATENCY = 3
)(
    input  wire                         sys_clk,
    input  wire                         rst_n,
    input  wire                         enable,
    input  wire                         data_valid,
    input  wire signed [DATA_WIDTH-1:0] data_in,
    output reg                          coeff_load_over,
    output reg                          data_ready,
    output reg  signed [13:0]           data_out
);
localparam Scale_factor = 44;

reg  signed [COEFF_WIDTH-1:0]  coeff_reg   [0:TAPS-1];
reg  signed [DATA_WIDTH-1:0]   shift_reg   [0:TAPS-1];
wire signed [OUTPUT_WIDTH-1:0] mult_result [0:TAPS-1];
reg  signed [OUTPUT_WIDTH-1:0] acc_pipe    [0:TAPS-1];
reg  [TAPS+MULT_LATENCY:0]     valid_pipe;

// 1) 乘法器 IP 核并行例化
genvar n;
generate
    for (n = 0; n < TAPS; n = n + 1) begin : mult_gen
        mult_gen_0 mult_gen_inst (
            .CLK (sys_clk),
            .A   (shift_reg[n]),
            .B   (coeff_reg[n]),
            .P   (mult_result[n]),
            .CE  (mult_ce[n])
        );
    end
endgenerate

// 2) 考虑乘法器延迟的累加流水线
genvar k;
generate
    for (k = 0; k < TAPS; k = k + 1) begin : acc_pipe_gen
        always @(posedge sys_clk or negedge rst_n) begin
            if (!rst_n) begin
                acc_pipe[k] <= 0;
            end else if (enable) begin
                if (valid_pipe[k + MULT_LATENCY]) begin
                    acc_pipe[k] <= (k == 0) ? mult_result[k]
                                            : (acc_pipe[k-1] + mult_result[k]);
                end
            end else begin
                acc_pipe[k] <= 0;
            end
        end
    end
endgenerate

// 3) 对齐有效节拍并做定点截位输出
always @(posedge sys_clk or negedge rst_n) begin
    if (!rst_n) begin
        data_out   <= 0;
        data_ready <= 0;
    end else if (enable) begin
        data_out   <= acc_pipe[TAPS-1][Scale_factor-1 : Scale_factor-14];
        data_ready <= valid_pipe[TAPS + MULT_LATENCY];
    end else begin
        data_out   <= 0;
        data_ready <= 0;
    end
end
```

### 2. Python 滤波器系数计算与 `.coe` 导出

使用 Kaiser 窗按采样率、通带与阻带指标自动估算奇数阶数，将浮点系数量化为 32 位有符号定点数（Q31），直接输出可供 Vivado ROM IP 加载的十六进制 `coeff.coe`。

<p class="code-caption"><strong>FPGA/DSP/script/dsp.py</strong> · Kaiser 窗设计与 Q31 系数导出</p>

```python
fs = 40e6          # 采样频率: 40 MHz
coeff_width = 32   # 系数量化位宽
fc = 1e6           # 通带截止频率
f_stop = 10e6      # 阻带起始频率
stop_atten = 40    # 阻带衰减: 40 dB

norm_fc = fc / (fs / 2)
width = (f_stop - fc) / fs
n, beta = signal.kaiserord(stop_atten, width)
if n % 2 == 0:
    n += 1

h = signal.firwin(n, norm_fc, window=('kaiser', beta))
scale_factor = 2**(coeff_width - 1) - 1
h_int32 = np.int32(np.round(h * scale_factor))

with open('coeff.coe', 'w') as fid_hex:
    fid_hex.write('MEMORY_INITIALIZATION_RADIX=16;\n')
    fid_hex.write('MEMORY_INITIALIZATION_VECTOR=\n')
    for i, val in enumerate(h_int32):
        hex_val = format(struct.unpack('<I', struct.pack('<i', val))[0], '08X')
        fid_hex.write(f'{hex_val};' if i == len(h_int32) - 1 else f'{hex_val},\n')
```

<details class="code-fold">
<summary>展开查看：SPI 双 FIFO 解耦控制模块（FPGA/SPI/src/SPI_control.v）</summary>
<div class="code-fold-body" markdown="1">

通过 `SPI_TX_FIFO` / `SPI_RX_FIFO` 将上层 `valid/ready` 流接口与外部 SPI 串行收发速率解耦，并支持运行时配置 `CPOL` / `CPHA`。

```verilog
// TX FIFO 读取控制：当 SPI 从机准备好接收数据且 FIFO 非空时读取
assign tx_fifo_rd_en    = spi_tx_data_ready && !tx_fifo_empty;
assign spi_tx_data_vld  = !tx_fifo_empty;
assign tx_data_in_ready = !tx_fifo_full;

// RX FIFO 写入控制：当 SPI 从机有有效数据且 FIFO 未满时写入
assign rx_fifo_wr_en     = spi_rx_data_vld && !rx_fifo_full;
assign rx_data_out_vld_w = !rx_fifo_empty;
assign spi_rx_data_ready = !rx_fifo_full;

SPI_slave SPI_slave_inst (
    .sys_clk        (sys_clk),
    .rst_n          (rst_n),
    .data_in        (spi_tx_data),
    .data_in_vld    (spi_tx_data_vld),
    .data_in_ready  (spi_tx_data_ready),
    .data_out       (spi_rx_data),
    .data_out_vld   (spi_rx_data_vld),
    .data_out_ready (spi_rx_data_ready),
    .nCS            (nCS),
    .DCLK           (DCLK),
    .MOSI           (MOSI),
    .MISO           (MISO),
    .CPOL           (CPOL),
    .CPHA           (CPHA)
);
```

</div>
</details>

## 工程价值

项目最终形成了覆盖采集、处理、控制、通信和输出的混合系统资料库。它的价值不仅是一次竞赛结果，更在于把常见 FPGA/MCU 接口整理成可复用模块，并留下引脚表、采购清单、驱动资料和验证工程，方便后续项目快速启动。

## 技术栈

Verilog · FPGA · STM32 · C · AD9226 · DA9764 · FIFO · FIR · SPI · IIC · UART · Vivado · ModelSim · Python · MATLAB
