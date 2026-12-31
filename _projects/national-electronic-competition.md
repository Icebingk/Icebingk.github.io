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
  - Python
highlights:
  - "AD9226 / DA9764 双异步 FIFO 跨时钟域，DAC 内置 DDS 自检模式"
  - "参数化 12 抽头流水线 FIR + Python Kaiser 窗 Q31 自动生成 .coe"
  - "STM32 三引脚切换 7 种 SPI 压力用例（含片选异常中断恢复测试）"
excerpt: "FPGA 与 STM32 协同的混合信号链竞赛工程，整理了高速 AD/DA、流水线 FIR、异常片选 SPI 验证、动态时钟配置和射频前端资料。"
---

## 架构分工与仓库设计

全国大学生电子设计竞赛只有四天三夜，比赛期间最耗时间的通常是排查基础外设和接口时序。这个仓库是赛前围绕信号类赛题搭建的整机基础平台，采用“FPGA 管高速并行数据流，STM32 管控制与外设交互，模拟/射频板管前端调理”的三层分工。

仓内除了 FPGA RTL 源码和 STM32 F407 / F429 工程，还配套整理了 LNA 20 dB 低噪放、自动增益（AGC）、混频器和 QN8027 FM 调制硬件电路，以及引脚连接表与器件清单。这样做的好处是进入赛题后可以直接拼接已验证的子模块，把精力集中在题目特定的算法和指标上。

## 核心子系统实现

### 1. AD9226 / DA9764 信号通路与自检设计

采集端 AD9226（12 bit、65 MSPS）按大端格式接入，输出端 DA9764（14 bit、125 MSPS）按小端格式输出。采样时钟、系统处理时钟与 DAC 输出时钟彼此独立，两端驱动模块内部都挂接了异步 FIFO 隔离时钟域，防止跨时钟域亚稳态。

在 `DAC_Generate` 中特意保留了一个 `default_mode` 开关：打开时模块脱离上游逻辑，直接输出内部正弦表当作 DDS 信号源。板级联调一旦示波器看不到波形，切到默认 DDS 模式就能立刻判断故障在后级模拟/DAC 电路，还是在前级 ADC 与数字处理链。

### 2. 参数化流水线 FIR 与 Python 量化脚本

为了避免手算滤波系数出错，我们用 Python 脚本按采样率（40 MHz）、通带截止频率、阻带起始频率和衰减指标（40 dB）调用 `scipy.signal.kaiserord` 估算 Kaiser 窗奇数阶数，将浮点系数直接量化为 32 位有符号定点数（Q31），自动导出 Vivado ROM 可直接读取的十六进制 `coeff.coe`。

Verilog 侧的 `FIR` 模块把系数加载与乘加计算拆开：复位释放后先从 `coeffs_rom` 顺序装填 `coeff_reg[0:TAPS-1]`，装完拉高 `coeff_load_over`。工作阶段用 `generate` 并行例化 `TAPS` 个乘法器 IP（`mult_gen_0`）。因为乘法器 IP 内部有 3 拍流水延迟（`MULT_LATENCY = 3`），模块专门维护了一条长度为 `TAPS + MULT_LATENCY + 1` 的有效信号移位链 `valid_pipe`，让第 `k` 级累加器严格在 `valid_pipe[k + MULT_LATENCY]` 有效时动作，最后截取高位 14 bit 输出给 DAC。

<p class="code-caption"><strong>FPGA/DSP/src/FIR.v</strong> · 补偿乘法器延迟的参数化流水线 FIR</p>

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

<p class="code-caption"><strong>FPGA/DSP/script/dsp.py</strong> · Kaiser 窗设计与 Q31 `.coe` 导出</p>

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

### 3. 双 FIFO SPI 从机与异常片选联调

FPGA 与 STM32 之间采用 SPI 通信。FPGA 端把收发缓冲（`SPI_TX_FIFO` 和 `SPI_RX_FIFO`）与底层串行移位核（`SPI_slave`）拆开，上层只面对标准 `valid / ready` 握手，底层支持运行期切换 `CPOL` 和 `CPHA`。

为了让通信在竞赛现场足够抗折腾，STM32 F407 端用 `PA10`、`PA11`、`PA12` 三个引脚编码了 7 种测试模式。除单字节收发和连续 10 字节全双工外，模式 6 和模式 7 专门在连续传输 12 字节期间故意制造异常：发/收完第 5 字节后突然拉高 `nCS`，继续传输到第 10 字节后再拉低 `nCS`，以此验证 FPGA 从机状态机在片选意外中断时不会锁死或错位。

<details class="code-fold">
<summary>展开查看：SPI 双 FIFO 解耦控制桥（FPGA/SPI/src/SPI_control.v）</summary>
<div class="code-fold-body" markdown="1">

利用 `SPI_TX_FIFO` 与 `SPI_RX_FIFO` 隔离上层数据流和外部 `DCLK` 节拍，控制逻辑根据空满标志直接派生握手信号。

```verilog
assign tx_fifo_rd_en    = spi_tx_data_ready && !tx_fifo_empty;
assign spi_tx_data_vld  = !tx_fifo_empty;
assign tx_data_in_ready = !tx_fifo_full;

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

### 4. 复位管理与动态时钟扫频

除主通路外，仓库还统一了基础基础设施模块：`Reset/reset_n.v` 采用异步置位、两级同步释放，并在释放后通过计数器额外保持 10 个周期低电平复位，确保下游状态机稳定就绪；`Time_Tree/MMCM_Control.v` 则用 5 张查找表 ROM 驱动动态重配置 MMCM（`time_tree_dy`），按状态机步进扫描不同频点。

## 技术栈

Verilog · FPGA · STM32 · C · AD9226 · DA9764 · FIFO · FIR · SPI · IIC · UART · Vivado · ModelSim · Python · MATLAB
