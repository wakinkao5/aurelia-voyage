# 日本九區／47 都道府縣批次準備（V2.1 驗收）

- 這是部署前、零網路的規劃器，不會蒐集或正式匯入。地區分組直接比對正式 V2.0.3 的 javaScript 索引：三重列 AV 關西，沖繩獨立九區。ISO 3166-2 JP-01～JP-47 的順序按日本政府 e-Stat 表核對。
- 預設一次列 47 地；可透過區名選一整區，不用輸各城市或景點名稱。規劃是取樣上限，不是全縣清冊。
- 例：從儲存庫根目錄執行 `PYTHONPATH=tools python -m av_intake.nationwide --region 關西 --limit 100 --checkpoint /tmp/av-jp-progress.json`。第一次可省略 checkpoint。輸出到 stdout，執行調度或 CI 可將 JSON 存為 artifact。
- 進度檔 schema 為 `av-jp-progress-v1`，`jobs` 以 planner 產生的 id 辨識同縣同 profile 及配額；只有 completed + payload sha256 + UTC 時間可跳過。失敗、未完成及 profile/配額變更都留佇列。此階段僅驗證讀取與判斷；後續 executor 必須在檔案驗證通過及原子落盤後才產生 receipt。進度檔不是授權，不應從未信任來源採用。
- 若 47 縣各規劃三組，完成一輪的無重試請求上限為 235（每縣查得到 1 個行政關係、驗證 1 個 area、最多 3 組取樣）。2.5 秒節流的調度下限約 10 分鐘，不含服務運算、封包、快取或重試。建議每次只啟動一區，依公開 Overpass 當時的服務條件調低限額，絕不自動切換鏡像規避限流。
- 預覽地址、POI、原始檔、輸出留在開發／候選工作區。只會標示 OSM 授權分區，還沒對 47 地解析 live boundary；Wikidata、政府、觀光協會資料不能自動假定為 47 縣已接通。

## V2.1.1 既有引擎接線（未啟動）

1. 以 planner pending jobs 作矩陣。每工作內用既有 Net 的 checked→cache→retry 一次一縣，不接受任意使用者 URL。先執行 `boundary_probe(iso)` 並用 `verified_relation` 要求 1 筆同 ISO、同 admin_level 的 relation；其次用 `area_probe` 和 `verified_area` 要求恰好一個 map_to_area 成功。零或多筆、HTTP 200 含 remark 與沒有 area 都記錄 blocked，不能將空結果當完成。
2. 只把實際驗證的 relation 傳入 `specimen_query` 各組，由既有原始快取、來源分類、Matcher、schema projection 處理；建議將既有 osm.records 的 payload decode 抽出可共用函式。不使用猜測 bbox 或把縣名誤寫為城市：只接受來源確認的 addr:city 或經審查的市町村邊界連接，其他標記待審。跨組／跨縣對同一 OSM element ID 要合併去重；遭覆蓋的舊資料不得寫入正式站。
3. 候選寫入 planner 指定的分縣資料夾、發布前保留 ODbL 分組。校驗檔案與每組資料均通過後，runner 再原子記錄完成及輸出 sha。預估重跑只處理 pending；不因查不到而挑其他位置蒙混補數。
