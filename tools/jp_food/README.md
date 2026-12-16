# AV 日本美食資料品質比對
- 只讀取正式版本的 jp222 資料分片，沒有旅遊書、Firebase、GitHub 或發布權限。
- 首次定義：source_branch_verified 只代表官方頁確有該店名、城市與完整地址特徵，不代表已確認營業、品質、評價、價格或照片權利。name_only_matches 是品牌／名稱比對命中，不能視為分店核實。candidate_unverified 是待辦。published 固定為 0。
- 自動請求只針對事先驗證的官方店家或地方觀光單位域名，先檢查 robots，單來源最短每兩秒一次，尊重較慢 crawl-delay；每個批次設上限。未知來源、社群與評分平台不抓。登入、付費、CAPTCHA 均不處理。資料僅輸出核對結果，不儲存站方內文。
- 正式發布且確認無重大問題後，執行：`python audit.py --run --limit 400 --network-budget 12 --continuous 54`。每筆 SQLite 提交，之後用同一個 checkpoint.sqlite 接續，來源暫時異常隔天重試（最多三次），無新資料可驗時停止。
- 測試：`python audit_test.py`。
