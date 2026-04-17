export interface OrderDraft {
    orderId: string;
    userName: string;
    amount: number;
    note?: string;
  }
  export function buildOrderDraft(payload: any): OrderDraft {
    // HEAD 分支：把 userName 重命名为 customerName，并新增 source/channel
    return {
      orderId: String(payload.orderId ?? ""),
      customerName: String(payload.userName ?? "").trim(),
      amount: Number(payload.amount ?? 0),
      source: payload.source ?? "web",
      channel: payload.channel ?? "organic",
      note: payload.note
    };
}