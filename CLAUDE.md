@AGENTS.md

# CARDI 維護

- 更新信用卡權益、把新卡加進帳本或卡庫：先讀 `docs/maintenance.md`。
- 共用帳本是使用者的真實資料：先 `node scripts/ledger.mjs pull` 備份，patch 試跑沒問題再加 `--write`；本機測試用 `--base http://localhost:5185`。
- push 到 `main` 會自動部署到 Vercel，使用者要求才推。回報用繁體中文。
