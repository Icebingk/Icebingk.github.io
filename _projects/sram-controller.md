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
  - "支持严格优先级（SP）与加权轮询（WRR）双模式 QoS 调度"
  - "集成 17 端口读写仲裁、MMU 地址映射与 64/72 Hamming SEC-DED 纠错"
excerpt: "16 端口、8 优先级队列的高速共享 SRAM 缓存控制器，覆盖多路轮询仲裁、WRR/SP QoS 调度、空闲块回收与 64/72 Hamming ECC 校验。"
---

## 项目背景

该项目为 **全国大学生 FPGA 创新设计竞赛**工程，目标是设计一套支持多端口并发接入的高速共享 SRAM 缓存管理模块。系统面向 **16 个独立业务端口**（每端口支持 **8 个优先级队列**、单端口目标带宽 1 Gbps，系统设计时钟 300 MHz），统一调度 **32–64 块 288 Kbit SRAM 单元**，实现按包动态共享缓存、QoS 调度、空闲内存回收以及数据 ECC 校验。

## 系统架构与核心模块

- **输入端口与数据包处理（`in_com` / `data_in_top`）：** 接收 `wr_sop / wr_eop / wr_vld / wr_data` 帧流，向空闲内存管理模块申请块头指针，并将头指针、目标端口和优先级打包为描述符送往队列控制模块。
- **队列描述符与输出 QoS 调度（`queue_descriptor_top` / `data_out_top`）：** 按目标端口和 8 级优先级组织输出队列，上电默认严格优先级（SP），通过 8-bit CSR 指令可动态配置各队列权重并切换至加权轮询（WRR）模式。
- **多路读写仲裁（`arbitration_round_robin` / `sram_arbitration`）：** 对 16 个业务端口与 1 个空闲链表管理端口共 **17 路读写请求**做轮询汇聚，通过读写队列 FIFO 与 MMU 完成握手交互，并通过流水线透传返回端口号。
- **内存管理单元与 ECC 校验（`sram_mem_mmu` / `mem_ecc_check`）：** 完成逻辑地址到多体 SRAM 片选与块内地址的映射，写入侧附加 8-bit 汉明校验码（64→72 bit），读出侧执行单比特自动纠错与双比特错误上报（`err`）。
- **空闲内存管理（`mem_free_ctrl_top`）：** 复位初始化空闲块链表，处理写侧块申请与读出完成后的内存块回收。

## 核心代码节选

### 1. 64/72 bit 汉明码 SEC-DED 译码与单比特纠错

数据从 SRAM 读出后，译码器对 64-bit 数据重新计算校验位并与读出的 8-bit 旧校验位异或生成伴随式（`chkbits_comp`）：当最高位为 `1` 且低 7 位落在合法位索引范围内时，自动翻转出错比特并置位 `sbit_err`；检测到双比特不可纠正错误时置位 `dbit_err` 上报系统。

<p class="code-caption"><strong>src/rtl/core/mem_ecc_check_o_new.v</strong> · Hamming (72, 64) SEC-DED 译码纠错</p>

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
    output              sbit_err,   // 单 bit 错误标志（自动纠正）
    output              dbit_err    // 双 bit 错误标志（上报异常）
);
    // 伴随式计算：重算校验位 ^ 读出校验位
    always @(*) begin
        chkbits_comp = (!sram_rst) ? 8'b0 : (chkbits_new ^ chkbits_old);
    end

    // SEC-DED 判别与单比特自动翻转纠正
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

### 2. 读写仲裁队列与 MMU 握手控制

`sram_manager` 位于 17 端口轮询选择器与 SRAM MMU 之间，分别维护写请求 FIFO 与读请求 FIFO，并在 MMU 读出延迟路径上串联 7 级端口号流水寄存器（`rd_pipelining_reg_level_0..6`），确保返回数据能够准确路由回发起请求的端口。

<p class="code-caption"><strong>src/rtl/core/sram_arbitration.v</strong> · 写队列流控与 MMU 握手桥接</p>

```verilog
// 兼容单拍(1)与整块(9)读包模式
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

// 同步延迟一拍生成对 MMU 的 wr_valid 握手信号
always @(posedge sys_clk or negedge rst_n) begin
    if (!rst_n)          wr_valid <= 1'b0;
    else if (wr_fifo_out_en) wr_valid <= 1'b1;
    else                 wr_valid <= 1'b0;
end

// 读路径经多级流水对齐 MMU 读延迟后输出目标端口号
assign out_addr     = addr_num;
assign out_port_num = rd_pipelining_reg_level_6;
assign rd_valid     = rd_valid_pipelining_level_0;
```

<details class="code-fold">
<summary>展开查看：8 优先级队列加权轮询（WRR）调度器（src/rtl/core/data_out_ctrl_wrr.v）</summary>
<div class="code-fold-body" markdown="1">

为每端口 8 个优先级队列维护独立剩余权重计数器，按权重配额依次响应非空队列；当所有有效队列本轮权重消耗完后，从 CSR 配置寄存器重新装载权重开启新一轮调度。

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

// 命中有效队列后扣减对应权重；若本轮权重耗尽则统一重载 CSR 权重
assign work_point_vld = ~all_void & out_vld_flag & |queue_point_vld;
```

</div>
</details>

## 验证与工程收获

项目围绕单模块单元测试（仲裁、ECC、空闲内存管理、队列描述符、CSR）与顶层联调（`sram_ctrl_top_tb`）建立分层仿真体系，并完成了 Vivado 综合与网表检查。团队通过 Git 协作与模块接口文档同步推进各子系统，使我深入掌握了高并发共享缓存中的请求仲裁、流水延迟对齐与 ECC 容错设计。

## 技术栈

Verilog · SystemVerilog · SRAM MMU · Round-Robin 仲裁 · WRR / SP QoS · Hamming 64/72 ECC · Vivado · Git
