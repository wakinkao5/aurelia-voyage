# AURELIA VOYAGE V1.0

純 HTML、CSS、JavaScript PWA。可由 GitHub Pages 從 `main` 分支根目錄發布。
正式專案上線前需要完成下列 Email 驗證與需求接收設定。

## 本機操作

在專案根目錄執行 `python3 -m http.server 8000`，以瀏覽器開啟 `http://localhost:8000/`。
未設定 Email 服務時以本機模式運作。此模式適合行程檔案交換及驗收。啟用 Email 驗證後，私人旅遊書依已驗證帳號分開儲存。本機模式資料先備份，之後可手動匯入已驗證帳號。
同一裝置的資料由瀏覽器管理。共用電腦請登出並使用不同瀏覽器設定檔。保留 JSON 備份以防瀏覽器清除本機資料。

## 啟用 Email 驗證與需求提交

1. 建立專用 Supabase 免費專案，在 SQL Editor 執行 `setup.sql`。管理者在專案 Dashboard 的 Table Editor 讀取 `travel_requests`。啟用帳號時應保留 Email 驗證。
2. 設定支援外部地址的 SMTP，確認選用服務的免費額度、寄件網域及寄件驗證。Supabase 預設寄信只供已授權的專案成員測試。設定 Auth 的 Magic Link 模板，使用 `{{ .Token }}` 顯示一次性驗證碼。SMTP 登入資料留在 Supabase 後台。
3. 在 `config.js` 設定專案 URL 與 publishable key。僅使用公開客戶端金鑰。專案資料依資料列政策隔離。在 `sw.js` 提升快取版本，再部署。
4. 使用不同網域的兩個測試信箱驗證收碼、登入、提交、管理者接收與資料隔離。測試同一需求在請求重試時只保留一筆。

## 交付行程

管理者讀取需求紀錄及需求編號，人工整理後以 ChatGPT 協助規劃。客戶聯絡資料與其他可識別資訊留在私有工作區。
將行程整理為 `{"title":"專案名","days":[{"date":"","theme":"當日主題","stops":[{"name":"景點名","city":"城市","intro":"簡介","source":"https://官方資料"}]}]}`。
可用 `python3 make_book.py draft.json delivery.json --request-id UUID --revision 1` 生成檔案，再透過約定的私有管道交付。更新交付時提高 `--revision`。客戶從「共享行程」匯入，可保留自己的編輯版本，並接收新版建議。
營業時間、票價與歷史應有來源。照片需附授權說明，缺少合適素材時保留純文字。

## 分享與離線

旅伴可下載或透過手機原生分享 JSON，收到後在各自的「共享行程」匯入。一般郵件及桌面 LINE 可手動附上檔案。相同行程匯入時會顯示版本並詢問是否另存。
PDF 由系統列印視窗產生，選「儲存為 PDF」。分享匯出排除原始需求與私人備註。跨裝置不自動同步。
目前以檔案交換為準，專屬網址與 QR 尚未啟用。外部照片依連線與瀏覽器快取顯示。
更新前提高 `sw.js` 的快取版本。關閉所有舊版頁面後重新開啟即可套用新版。更新不清除 IndexedDB。
