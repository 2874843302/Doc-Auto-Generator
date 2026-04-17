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
          userName: String(payload.userName ?? "").trim(),
          amount: Number(payload.amount ?? 0),
          currency: payload.currency ?? "CNY",
          priority: payload.priority ?? "normal",
          note: payload.note
      };
}