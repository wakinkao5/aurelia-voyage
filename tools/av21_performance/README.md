# AV V2.1 隔離容量驗收

測試資料全為合成：1 個國家、8 個測試區域、40 個測試城市，30,000／50,000／100,000 筆，每個 JSON 分片最多 100 筆。渲染、Service Worker、Cache Storage 和 IndexedDB 都實際在 Chromium Headless 131.0.6778.0 執行；390×760 CSS px、觸控／手機模式、Chrome DevTools 4 倍 CPU 減速、同機 loopback，不模擬行動網路。每個規模重建瀏覽環境 5 次，下表為中位數，非真實手機總 RAM／正式站 SLA。沒有使用或寫入正式資料，也沒有載入外部圖片。

| 規模 | 首頁冷啟至可操作 | 首頁解碼 bytes，shell＋索引 | 首頁景點分片請求 | 國家＋區域索引過濾 | 首次開啟一城：載入 ms／筆數 | 單城市名稱搜尋 | JS heap：首頁／保留 4 城後 | 同時載入其他城市時旅遊書讀寫 |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 30,000 | 101.1 ms | 18,846 | 0 | 0.1 ms | 33.5 ms／750 | 4.3 ms | 1.19／2.72 MiB | 4.2 ms |
| 50,000 | 118.0 ms | 27,036 | 0 | 0.2 ms | 47.5 ms／1,250 | 4.2 ms | 1.20／3.28 MiB | 4.8 ms |
| 100,000 | 92.0 ms | 46,596 | 0 | <1 ms | 77.5 ms／2,500 | 6.1 ms | 1.23／4.68 MiB | 5.7 ms |

- **按需載入。** 首頁只讀 shell 與索引，不要求景點分片。首次選擇城市分別讀 8／13／25 個分片，最大單片約 20.9 KB。全目錄若一次載入則約 6.26／10.44／20.89 MB。記憶 LRU 最多保留 4 個城市。MiB 為 V8 GC 後 JS heap，未包括圖片解碼、瀏覽器程序與 OS RAM。
- **圖片延遲驗證。** 渲染 20 張卡片，作業初段載入中位 5 張；預先確認末張尚無 src，捲到末張後確實解碼，請求數中位 10。沒有使用真照片。
- **PWA 容量。** 常規 65 張實際請求後，圖片快取保留 32 張、381,568 bytes；離線可讀尾圖。獨立位元組壓力測試送 8 張約 120 KB／張，512 KiB 限制讓快取只保留 4 張、481,616 bytes，舊圖退出、尾圖保留。Shell 獨立存放，不快取候選分片。
- **旅遊書本機替身。** 用隔離的 20 筆行程重排、IndexedDB 交易提交並讀回核對。初版並行讀取大量城市分片時中位延遲 30.1／45.8／79.1 ms，發現資料讀取與旅遊書爭用。改善限定每批最多 4 個分片請求，在批次和解析交界先讓已開始的旅遊書交易完成。新版在首批城市分片已發出請求後測，並行中位 4.2／4.8／5.7 ms；閒置中位 2.9／3.4／3.3 ms、離線 2.1／2.0／1.7 ms，資料讀回核對成功。這不測 AV 真正會員同步、離線資料庫或關西旅誌。
- **正式版只做原始碼檢視。** 固定 V2.0.3 提交 afb48f1 的 [japan-guide.js](https://github.com/wakinkao5/aurelia-voyage/blob/afb48f1b7546e9b7d85226a10a759056758d262d/japan-guide.js) 進入基本資料時會用 Promise.allSettled 要求各區， [sw.js](https://github.com/wakinkao5/aurelia-voyage/blob/afb48f1b7546e9b7d85226a10a759056758d262d/sw.js) 安裝時有九個日本資料片 precache、照片按 64 項逐出但沒位元組上限。不能把本次隔離原型的時間當正式站數字。未將十萬筆或任何模擬資料合入開發、會員或正式目錄；原型也不自動發布。

## 重跑

在具有 Python 3.10+、Pillow、Playwright Python 與可用 Chromium 的隔離環境執行：

```sh
python bench.py --chromium /path/to/chromium --variant baseline --repeats 5 --out benchmark-baseline.json
python bench.py --chromium /path/to/chromium --variant priority --repeats 5 --out benchmark.json
python cache_bytes_test.py /path/to/chromium
```

三份 JSON 保留各次樣本及中位數、容量壓測的實際輸出。首頁時間只到前端可操作，排除之後的 Worker 控制切換；首頁 bytes 為瀏覽器已解碼的 HTTP 資源大小，不是 gzip 線路流量。區域查詢時間小於計時器精度時視為 <1 ms；冷啟差異受容器負載影響，不應解讀為資料更多就一定更快。首頁只包含單一日本範圍的合成目錄，不是全球跨國搜尋。
