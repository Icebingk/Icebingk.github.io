---
layout: project
title: "高速多端口共享缓存管理模块"
order: 3
category: "FPGA"
featured: true
status: "completed"
github: ""
stack:
  - Verilog
  - SystemVerilog
  - SRAM MMU
  - Hamming 64/72 ECC
  - WRR / SP QoS
  - Vivado
highlights:
  - "16 端口 × 8 优先级队列动态共享 32–64 块 288 Kbit SRAM"
  - "576 bit 链表块管理（95% 有效载荷率）+ O(1) 空闲链回收"
  - "17 路轮询仲裁、7 级流水端口对齐与 64/72 Hamming SEC-DED 纠错"
excerpt: "面向 16 端口、8 优先级队列的共享 SRAM 缓存控制器，围绕双片 72 bit 编址、链表动态内存管理、冲突寄存、QoS 调度与 ECC 纠错展开设计。"
---

## 设计目标与系统约束

这个项目源自全国大学生 FPGA 创新设计竞赛，目标是做一个高速共享缓存交换引擎。系统需要同时服务 16 个独立业务端口，每个端口维护 8 个优先级队列，单端口目标带宽 1 Gbps，设计主时钟为 300 MHz。

后端物理存储由 32 到 64 块 288 Kbit 的偶数片 SRAM 组成。如果把 SRAM 按端口静态切分，突发流量大的端口很快会溢出，空闲端口的存储却白白浪费。因此整个架构的核心问题是：怎样让 16 个端口按包动态共享同一片 SRAM 池，同时不丢包、不乱序，并在 300 MHz 节拍下消化多端口并发读写冲突。

## 整体架构与数据通路

数据从进入到发出的完整路径分为五段：

1. 输入端口（`in_com`）用 FIFO 承接外部突发帧，解析控制帧中的 4 位目的端口和 3 位优先级。
2. 数据包处理模块（`data_in_top`）向空闲内存管理模块申请空闲块头指针，按 576 bit 数据块打包写入 SRAM，并把头指针、目的端口和优先级封装成描述符送往队列控制模块。
3. 队列描述符模块（`queue_descriptor_top`）按目的端口和优先级，把数据包挂接到对应输出队列的链表尾部。
4. 输出调度模块（`data_out_top`）读取各队列头指针，按严格优先级（SP）或加权轮询（WRR）调度发包；发包完成后，把已释放的数据块整条链挂回空闲链表尾部。
5. 多路仲裁与内存管理单元（`arbitration_round_robin`、`sram_arbitration`、`sram_mem_mmu`）统一接管 16 个业务端口和 1 个空闲管理端口（共 17 路）的物理 SRAM 读写，并在写入/读出边界执行 ECC 编解码。

## 核心设计细节

### 1. 64 片 SRAM 配对组织与 18 位编址

单块 288 Kbit SRAM 的端口位宽为 36 bit，深度为 `288 × 1024 / 36 = 8192`（对应 13 位片内地址）。因为系统内部数据位宽是 64 bit，加上 8 bit ECC 校验码后需要 72 bit 物理宽度，所以我们将 64 块 SRAM 按 `i` 和 `i + 32` 两两配对，组成 32 对 72 bit 存储体。

这样逻辑地址自然划分为 18 位：高 5 位片选（覆盖 32 对 SRAM），低 13 位片内地址。片选译码器在没有读写请求时保持空闲，不选中任何驱动器，因此 MMU 阵列本身在上电阶段不需要额外清零操作。

### 2. 576 bit 链表块与 O(1) 内存回收

为了支持任意整数倍端口位宽的变长数据包，系统把物理 SRAM 切分为固定大小的 576 bit 数据块（对应 9 个 64 bit 槽位）。其中首槽位的高 32 bit 充当块头控制字：

- `n_pt`（18 bit）：指向同一包或同一队列的下一块地址。
- `data_vld_len`（4 bit）：标记当前块内有效指针数，供读出时截断包尾。
- `pack_end`（1 bit）：包尾标志，读出模块据此判定一整包传输完毕。
- `p17_vld`（1 bit）与 `q_e`（1 bit）：分别标记首槽低 32 bit 有效性和优先级队列尾。

每个数据块有 544 bit 用于存有效载荷，存储利用率达到 95%。内存里只维护空闲链表和各优先级队列链表，并各自用首尾指针寄存器跟踪。发完一包数据时，空闲内存管理模块不需要逐块遍历释放，只需把空闲链表尾块的 `n_pt` 指向待回收包的首块，再更新空闲链尾指针即可在常数周期内完成回收。

### 3. 17 路轮询仲裁、突发连读与 7 级流水对齐

写操作只需把 64 bit 数据和 18 bit 地址压入写 FIFO，采集完即可返回 `ready`；轮询器采用每轮全响应机制，等当前轮所有已采样请求都发完才开启下一轮采集，防止低编号端口饿死其他端口。

读操作更复杂，涉及三处时序处理：

- 连续 9 地址突发读：当 `data_packet` 指示整块读出时，仲裁器暂停读 FIFO 出队，自动对起始地址 `p` 连续递增到 `p + 8`，同一批 9 个读请求共享同一个 5 位源端口号。
- 7 级端口号流水对齐：从读地址送入 MMU、经 SRAM 读出拼合 72 bit，再经过 ECC 校验返回数据，中间存在固定拍数延迟。仲裁器用 7 级移位寄存器（`rd_pipelining_reg_level_0..6`）缓存源端口号，确保数据回来时精确匹配发起端口。
- 双端口驱动器冲突寄存：MMU 内部为双端口读写设计了冲突抢占逻辑。若端口 1 和端口 2 同一拍命中同一对 SRAM，驱动器立即拉高 `busy` 暂停上游流水线，同时把被抢占端口的请求寄存下来，等优先端口执行完的下一拍自动补发，避免数据丢失。

<p class="code-caption"><strong>src/rtl/core/sram_arbitration.v</strong> · 写队列流控、突发兼容与 7 级流水端口透传</p>

```verilog
// 兼容单拍 (1) 与整块 (9) 读包模式
assign rd_packet_num_reg = (rd_packet_num == {PACKET_NUM{1'b0}}) ? 4'd9 : 4'd1;

// 写队列 FIFO 写入控制：轮询选中且 FIFO 未满时入队
always @(posedge sys_clk or negedge rst_n) begin
    if (!rst_n)
        wr_fifo_in_en <= 1'b0;
    else if (addr_wr_en && !data_addr_wr_in_fifo_full_sign)
        wr_fifo_in_en <= 1'b1;
    else
        wr_fifo_in_en <= 1'b0;
end

// 写队列 FIFO 读出控制：队列非空且 MMU 写通道就绪时发射请求
always @(*) begin
    if (!rst_n)
        wr_fifo_out_en = 1'b0;
    else if (!data_addr_wr_in_fifo_empty_sign && wr_ready)
        wr_fifo_out_en = 1'b1;
    else
        wr_fifo_out_en = 1'b0;
end

always @(posedge sys_clk or negedge rst_n) begin
    if (!rst_n)              wr_valid <= 1'b0;
    else if (wr_fifo_out_en) wr_valid <= 1'b1;
    else                     wr_valid <= 1'b0;
end

assign out_addr     = addr_num;
assign out_port_num = rd_pipelining_reg_level_6;
assign rd_valid     = rd_valid_pipelining_level_0;
```

### 4. Hamming (72, 64) SEC-DED 校验纠错

数据写入 SRAM 前经由 `ham_64_72_enc` 按 2 的幂次位置生成 8 位校验码，拆成两个 36 bit 分别写入配对 SRAM。读出时拼回 72 bit 送入 `ham_64_72_denc`，重新计算校验码并与读出的旧校验码异或得到 8 位伴随式 `chkbits_comp`。

当最高位总奇偶位 `chkbits_comp[7]` 为 1 且低 7 位落在 1 到 71 范围内时，说明发生单比特翻转，硬件直接翻转对应位并拉高 `sbit_err`；若伴随式非零但总奇偶位为 0（或索引越界），则判定为不可纠正的双比特错误，拉高 `dbit_err` 交由顶层丢弃异常数据。

<p class="code-caption"><strong>src/rtl/core/mem_ecc_check_o_new.v</strong> · Hamming (72, 64) SEC-DED 伴随式判别与单比特纠正</p>

```verilog
module ham_64_72_denc #(
    parameter aw   = 64,
    parameter chkw = 8
)(
    input               sram_clk,
    input               sram_rst,
    input  [aw-1:0]     data_in,
    input  [chkw-1:0]   chkbits_in,
    output [aw-1:0]     data_out,
    output              sbit_err,
    output              dbit_err
);
    always @(*) begin
        chkbits_comp = (!sram_rst) ? 8'b0 : (chkbits_new ^ chkbits_old);
    end

    always @(*) begin
        if (!sram_rst) begin
            sbit_err_r     = 1'b1;
            dbit_err_r     = 1'b1;
            data_chk_out_r = 64'b0;
        end else begin
            data_chk_out_r = data_chk_out_w;
            case (chkbits_comp[7])
                1'b1: begin
                    if (chkbits_comp[6:0] <= 71) begin
                        sbit_err_r = 1'b1;
                        dbit_err_r = 1'b0;
                        data_chk_out_r[chkbits_comp[6:0] - 1] =
                            ~data_chk_out_r[chkbits_comp[6:0] - 1];
                    end else begin
                        sbit_err_r = 1'b0;
                        dbit_err_r = 1'b1;
                    end
                end
                1'b0: begin
                    sbit_err_r = 1'b0;
                    dbit_err_r = (chkbits_comp[6:0] != 7'd0);
                end
            endcase
        end
    end
endmodule
```

### 5. 双模式 QoS 调度（SP 与 WRR）

系统初始化完成后默认工作在严格优先级（SP）模式，`work_state` 为 0。外部可通过 `csr_data_i` 和 `csr_write_en` 写入 8 位配置指令：最高位为指令使能，中间 6 位写入指定优先级队列的权重值，最低位控制切换到加权轮询（WRR）模式。切换到 WRR 前必须先配好各队列权重，否则默认权重为 0 的队列不会被轮询。

<details class="code-fold">
<summary>展开查看：8 优先级队列加权轮询调度器（src/rtl/core/data_out_ctrl_wrr.v）</summary>
<div class="code-fold-body" markdown="1">

每个优先级队列维护独立剩余权重计数器，命中有效队列时扣减 1；所有有效队列本轮权重耗尽后，统一从 CSR 权重寄存器重装载进入下一轮。

```verilog
always @(posedge sys_clk or negedge rst_n) begin
    if (~rst_n) begin
        for (j = 0; j < `PRIORITY; j = j + 1)
            req_vec_wt_r[j] <= 'd0;
        out_vld_flag <= 1'b0;
    end else begin
        if (work_point_read) begin
            for (j = 0; j < `PRIORITY; j = j + 1)
                req_vec_wt_r[j] <= req_vec_wt_r_nxt[j];
        end
        out_vld_flag <= out_vld_flag_nxt;
    end
end

assign work_point_vld = ~all_void & out_vld_flag & |queue_point_vld;
```

</div>
</details>

## 验证架构与已知局限

团队按自底向上的方式搭建了分层仿真目录：先独立测试 `arbitration_tb`、`mem_free_ctrl_tb`、`queue_descriptor_ctrl_tb`、`data_out_ctrl_asr_wrr_tb` 和 `sram_csr_tb`，确认各模块边界握手无误后，再接入自定义 SRAM 行为模型跑 `sram_ctrl_top_tb` 顶层联调，并完成了 Vivado 综合网表检查。所有关键位宽和 SRAM 片数统一收口在 `top_define.v` 宏文件中，方便按目标器件缩放规模。

当前设计存在两个明确局限：

1. 固定 576 bit 数据块对极短数据包（例如只有几字节的控制帧）会造成块内空间浪费，后续可以探索按包长分档的多级块池。
2. 上电复位后必须遍历所有块并串联初始空闲链表，在 `init_finished` 拉高前无法接收外部业务流量，大容量场景下会增加启动等待时间。

## 技术栈

Verilog · SystemVerilog · SRAM MMU · Round-Robin 仲裁 · WRR / SP QoS · Hamming 64/72 ECC · Vivado · Git
