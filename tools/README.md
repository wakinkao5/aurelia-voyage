# 景點實景圖庫

在專案根目錄使用 Node 22.12+、Python 3.11+ 及 requests、beautifulsoup4、Pillow。執行前先備份。AV_CACHE 預設為 ../cache，請保留此目錄，勿將下載快取放進發布網站。

1. 用 node tools/catalog.mjs 輸出實際上架清單。沿用網頁的去重與篩選程式。
2. 用 python tools/collect.py discover 500 每次再取最多 500 個新的 Wikidata ID（每組 50 個）。省略數字可繼續至全部完成。失敗批次下次重新抓，成功批次以 p18.json 原子寫入。同步快取中的 p18.json 至 tools/p18.json，保留跨機進度。
3. 用 python tools/media.py 100 批次核對新的 Commons 候選，已有審核紀錄或完成上架的項目會跳過。每檔分開保存，網路失敗重跑同指令。choices.json 可指定人工確認過的精確地標候選檔名，優先於 P18。
4. 逐一看快取中同名雜湊的 JSON 與 WebP，對照原文、地區、作者、作品頁與裁切。只有確認地標和授權後才把景點 key 與檔名寫入 approved.json。對異地、圖畫、模糊、多人特寫、權利不清楚或非主體照片不予核准。
5. 執行 python tools/publish.py 產生 photos 下按地區與 QID 尾碼分片的索引、兩種圖寬、coverage.json 與 missing.json。checked.json 記錄已核准來源，decisions.json 保留候選處理紀錄。基準為 1.7.14 原有 366 筆，移除兩筆低解析圖。索引中的 1.7 舊圖保留既有本機縮圖，勿將不同尺寸重複計數。
6. 檢查 git diff、網站總大小、各國及各類別抽樣、PWA 更新與離線重開。避免接近 Pages 的 1 GB 上限，留意每月 100 GB 軟流量限制。每輪先在本機累積，不會自行部署。正式整批發布時同步更新 release.js 和 release-worker.js。

## 維護分支續跑

先執行 python tools/discover.py，合併儲存庫與本機快取的進度，每次查詢 300 個未處理的 Wikidata ID。與 collect.py discover 擇一使用，勿同時寫入相同快取。空陣列表示查無 P18，非日本目的地另看 choices.json。執行 python tools/media.py 100 後用 python tools/review.py 產生本機聯絡表 review-*.jpg 及對照清單 queue.json。核對後再更新 approved.json 並執行 python tools/publish.py。候選內容不得直接合併進正式照片索引。
