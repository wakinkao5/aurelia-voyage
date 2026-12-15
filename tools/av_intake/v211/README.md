# 日本 50,000 候選資料庫（V2.1.1）
此分支只供開發與驗收；不部署 GitHub Pages、不寫入站點、使用者、旅遊書或 Firebase。run 的輸出均在 GitHub Actions artifact，O​​DbL 資料與圖片保留各自的來源和授權。新增仍是未核准候選，不等於匯入或正式上線。

## 啟動條件
僅在工具包 V2.2.1 **已正式部署並驗收**後，將一個 `tools/av_intake/v211/request.json` 提交至 `dev/av-v2.1.1-japan`，且不可提交到 main：
```json
{"mode":"candidate-only","toolkit_accepted":true,"production_commit":"已驗收正式提交的完整 SHA","pages_run":"該正式提交的 GitHub Pages Actions run ID","snapshot":"官方已發布的 japan-YYMMDD.osm.pbf"}
```
工作流程另行校驗成功的 Pages 執行、正式站與提交的版本檔一致且標示 V2.2.1，以及 snapshot 名稱。沒有 request 不會擷取，也不會定期發佈。

## 範圍及限制
- 沿用 V2.1 分類、商場規則、Matcher、AV 投影、授權檢核與 WebP 轉換。大規模使用 [Geofabrik Japan 摘要](https://download.geofabrik.de/asia/japan.html)，不以多個 Overpass 端點繞過使用限制。資料由 © OpenStreetMap contributors 提供，按 [ODbL](https://www.openstreetmap.org/copyright) 保存分區。
- 主來源是 OSM 命名 POI 點，縣市歸屬從可解析的行政區多邊形驗證，非完整地圖清冊。不明地址、商場位置及照片一律標記；非點型 POI 尚未接入。未驗證的實景照片一律不宣稱已目視核對。50,000 和 100% 照片都是目標，不保證實際可收錄數。
- 47 縣、九區、版本、缺口均在基準報告。比例為累計導向；現有宗教文化已超過其目標值，保留既有記錄，只把新資料優先分給尚有缺口的分類。
- 標準 runner、短期 artifact；不使用付費 runner、付費 API 或私人資料。首次實際執行尚需驗證下載、Actions 配額與各來源回應，不能將合成測試視為已採集。
- 解壓及原始資料先校驗雜湊；準備的點與面資料可由 GitHub cache 跨成功的執行重用。各縣候選在 Wikimedia 階段前先寫入分片，圖片階段以限速與時限控管。長期失敗僅重用仍有雜湊的資料。不要將未經確認的資料自動匯入。
- 合成端到端測試：`PYTHONPATH=tools python tools/av_intake/v211/check_fixture.py`。這是本地邊界與保護規則測試，並不是重跑三城或真實來源試抓。
