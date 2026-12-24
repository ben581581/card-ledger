// 2026-12-24：將 Unicard 由「只查詢優惠（lookupOnly: true）」改為一般追蹤卡片，
// 以便記錄 Unicard 消費（並與隔壁 Daybook 記帳自動連動）及進行當月方案最佳解分析。
export default function patch(data, h) {
  h.updateCard('Unicard', { lookupOnly: false });
}
