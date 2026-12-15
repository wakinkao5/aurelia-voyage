# AV V2.1 景點資料候選引擎

此資料夾只屬開發分支。不改 GitHub Pages、PWA、會員、Firebase、旅遊書、既有圖檔、版本號。本工具輸出候選檔，不會自行併入或發布。

## 本機執行
在儲存庫根目錄，以 Python 3.10+ 和支援 ES 模組的 Node 22+：
```sh
export PYTHONPATH=tools
node tools/av_intake/export_existing.mjs . > /tmp/av-existing.jsonl
python -m unittest discover -s tools/av_intake/tests -v
python -m av_intake --country JP --prefecture JP-27 --city osaka --sources osm \
  --limit 500 --batch-size 100 --reference /tmp/av-existing.jsonl --out /tmp/av21
# 再執行京都（--prefecture 26 --city kyoto）及東京都中心（--prefecture 13 --city tokyo）
```
`--out` 必須在儲存庫之外。可用 `--category restaurant,cafe,shop` 事後篩選本次來源樣本；先擷取再篩選，因此不保證每個指定分類有 500 筆。可選來源 `osm,wikidata,government,association`；福井只啟用 association。國家參數目前只有 JP，尚未實作全球自動尋界。京都與大阪均取都市中央測試區，東京取 23 區內的中央取樣，不代表全市、東京全都或完整商家名冊。先用固定分類配額與來源快照，讓重跑可比較。

`--images 12` 要求本機已裝 Pillow（可用免費開源版；不裝可保留預設圖）；從至多 12 筆候選中核查精確 Commons 連結、Wikidata P18、作者及可重用授權，讀檔成功才轉 WebP。資料庫、圖片文件分層；來源連結合法不代表圖片正確，仍維持待目視確認。圖片使用說明見 [LICENSES.md](./LICENSES.md)。

預設先讀本機校驗雜湊的原始資料，以原子寫入保留中斷點；`--offline` 不發網路請求、`--refresh` 明確重新擷取。原始回應與擷取時間在 `raw/`，不要把重播時間誤當資料更新時間；執行報告列出 `live`、`cached` 或錯誤。有限退避，尊重 Retry-After，遇 403 不切換鏡像規避。單次最多 500／來源；分類、ODbL 分區、縣市和頁面切片，不把全部載入首頁。原始資料或來源更換需等其提供方更新。
 
## 輸出與核對
- `candidate/JP/縣碼/城市/{candidates,review}/授權分區/001.json`：AV 欄位（`key,name,destination,pref,prefCode,city,tags,source,map,pin`）投影與獨立新增欄位；名稱優先採已提供的中文，沒有則用日文／來源名／英文。必填顯示名並不表示已翻譯；沒有來源的營業、交通、簡介、名稱保留空值。不直接餵現有 UI，避免缺值造成錯誤。
- `search-index.json` 是縣市的索引分區目錄；只下載需要的地區、授權索引及分片。媒體依卡片延遲載入；正式 UI 的 PWA 應保持有上限的獨立圖檔快取。本次不修改 UI 或 Service Worker。
- `report.json` 與 `logs/`：原始數、重複、既有、排除、候選、待審、完整度、可下載的來源對應圖片、每源耗時、錯誤。六種結果互斥且合計等於原始數。完整率是 11 個欄位的平均填寫率，不是營業或照片已驗證。沒有既有參考庫時不得列作新增。
- 基礎索引及精選均只讀；名稱正規化加多語別名、來源 ID、QID、完整地址、經緯度、分類與受限的官方網址共同判斷。保守規則會漏判／誤判，商場內店面、國際連鎖例外和暫停歇業需人工審核。沒有幾何全市覆蓋或商場定位資料時，不宣稱全數排除。
- 付諸正式整合前，必須核對授權分區、未確認營業、圖片主體、既有 ID 及例外店家。確認過的候選檔應以單獨審核 PR 送交維護者，人工精選永遠優先，不用試點輸出覆蓋現場資料。本版本沒有自動合併。

## GitHub Actions
`dev/av-v2.1-engine` 專用；本階段停用自動抓大阪即時資料的 push hook。提交專用 acceptance request 後，離線工作流程跑單元測試與合成快取驗證，無真實來源請求。支援工作流程參數：國家、縣、城市、分類、來源、上限、分批大小。GitHub 的 [workflow_dispatch 限制](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch) 要求檔案先存在預設分支，所以流程雖已定義，在維持 main 不變的這個階段不能由 Actions 按鈕啟動這個新工作流程；先用本機指令自訂參數，push CI 用於實際測試。沒有排程、無自動發布、無寫入權限。
 
依 [GitHub 用量說明](https://docs.github.com/en/actions/concepts/billing-and-usage)，公開儲存庫使用標準 GitHub-hosted runner 不收執行分鐘費用；儲存、快取與 artifact 仍遵守當前服務政策及配額。只用標準 runner、短期 artifact 與有界資料，不使用大型付費 runner。免費資料介面都無可用性保證。

## V2.1 最終驗收

可用「python -m av_intake.final_audit」稽核固定快照；三城重播用 --offline，正式站不更新。全國登錄表與手動批次規劃見 [NATIONWIDE_PREP.md](./NATIONWIDE_PREP.md)。region_queue 預設只出計畫；只有明確指定區域／縣、提供參考庫及獨立輸出目錄並另加 --execute 才會採集。此版未啟動該模式，只測合成回應與校驗續跑。
