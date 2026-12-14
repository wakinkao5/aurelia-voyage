# 跨裝置旅遊書：零新增費用方案（未上線）

V1.8.0 的 GitHub Pages 旅遊書以 IndexedDB 的 `[owner,id]` 儲存；既有 Email 只是本機分類。未啟用的 Supabase 程式只有需求表，不是旅遊書同步。舊 Cloudflare Worker 是獨立行程生成測試；沒有旅行書或使用者驗證的綁定，不改它的權限或配額。

## 建議
保留原 Pages 網址及訪客模式。另用 Firebase Spark 的 Email／密碼及驗證信，驗證成功後才顯示同步區。資料庫使用 Firestore。不要為一般公開 Email 登入沿用 Cloudflare 免費郵件寄送；其免費寄送限制不是任意新會員。不要啟用付費方案、升級或新增付費寄信服務。實際建立 Firebase 專案前須核實可用帳號及當時的免費限制。[驗證信額度](https://firebase.google.com/docs/auth/limits)｜[Firestore 免費配額](https://firebase.google.com/docs/firestore/quotas)｜[Cloudflare Email 文件](https://developers.cloudflare.com/email-service/)

## 資料隔離、離線與衝突
- 雲端書記錄按驗證後的 UID 與既有書 ID 區分。Firestore 規則拒絕未驗證、跨帳號及無驗證的讀寫；禁止直接覆蓋或任意硬刪。登出清除畫面中的雲端帳號資料及憑證，不接手其他帳號待同步的資料。
- 保留現在本機書庫。先處理新增式本機版本，分離各帳號的快取與待送佇列。重新連線時按基礎版本比對／交易更新，重送以操作 ID 去重。衝突保留獨立副本等待比較，不用「最後寫入者勝」抹掉旅遊書。PWA 不快取涉及私人書籍的網路回應。
- 舊資料遷移是可選，不會驗證後立刻自動上傳：先下載 JSON 備份，再預覽勾選要遷移的書；同 ID 同內容跳過，內容不同保留兩份。本機原件留存，恢復功能維持。附圖另行評估容量及隱私，初版不上傳私人照片。
- 上線前以合成資料驗收兩帳號隔離、拒絕未驗證 Email、跨裝置同時離線編輯、斷線重送、登出隔離、遷移去重及 JSON 往返。沒有通過不得連線至真正的旅遊書。

實際啟用前如尚未登入 AV 所屬的 Firebase Console，唯一需要帳號持有人處理的是在 Firebase Console 完成登入交接；不索取密碼、驗證碼、API 私鑰，也不需要為本次關西資料更新授權 Cloudflare。
