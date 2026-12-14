# 雙向同步開發實驗（非正式網站）
Base V1.9.0 f35d56a20852579702d74fce764eb2cc1171476c. This directory is not loaded by `app.js` or the service worker. It does not read the normal IndexedDB books database or connect to a production Firebase project. Use only synthetic data.

- `node --test sync-lab/sync-core.test.mjs`: exact test for one upload on a Mac-like client, untouched phone-like client receives, reverse edit arrives, racing edits preserve both versions, no guest/cross-account use, idempotent replay and duplicate migration detection.
- `firebase emulators:exec --only firestore --project demo-av-sync-lab --config sync-lab/firebase.json 'node sync-lab/firestore.test.mjs'`: security rules against simulated verified, unverified, wrong account and guest; rules test includes no direct writes without revision/receipt. For this workspace installation, the test resolves SDK from /tmp/av-sync-npm.
- `local-state.js`: from verified UID to a separate local sync cache/queue. Production UI must serialize saves and sync per UID across browser tabs and make account changes clear, never read other users' photos or existing books without the user's explicit selection. Add real email verification, login/logout and the explicit per-book first upload after backup; continue to support guest mode.
- Production checklist: Firebase setup on Spark, authorized Pages domain, verified real token after refresh, cloud receipts storage minimization/retention, error/retry states, migration preview, preserve user original + backup, browser/end-device verification. Keep the Cloudflare experimental AI Worker and current website unchanged until this checklist passes.
- Email authentication integration (local emulator only): `firebase emulators:exec --only auth,firestore --project demo-av-sync-lab 'node email-auth.test.mjs'` from this directory. The emulator's verification link is consumed by the test and no external email is sent. The test script passed; the CLI emitted an emulator shutdown error afterward (the result comes from the assertions, not the shutdown status).

## 08:51 最新需求：取消訪客模式
先前「保留訪客」已被使用者取消。下一正式版登入入口沒有訪客選項；Email 確認前不得進入主要功能或旅遊書。首次使用／新裝置必須連線驗證；已驗證同帳號、同裝置可用本機離線副本，不算訪客。原本站的訪客和本機資料不先關閉或刪除：先驗收真實登入和安全搬移，再發布關閉入口；登入後才可預覽及自選搬移本機舊書。此更新僅是開發分支的 access policy，尚未接正式 app，不能聲稱已停用現行入口。

## App preview and SDK
The main app routes through the account gate only when `av-sync-config.js`
exports a non-null configuration. The checked-in default is intentionally null.
For a disposable local browser test, copy the working tree and set the export
to `{firebase:{projectId:'demo-av-sync-lab',apiKey:'demo-key'},emulator:true}`.
Serve on localhost and start the Auth/Firestore emulators; never point
the emulated build at production. No custom auth domain or email delivery is
required for local synthetic tests. The app uses the same-origin bundle so the
PWA can load the SDK offline. To rebuild, install `firebase@13.5.0` and
`esbuild@0.28.2` in a temporary build directory, copy `web-sdk.entry.js` in
as `web-sdk.entry.mjs`, then run:
```sh
npx esbuild web-sdk.entry.mjs --bundle --minify --legal-comments=eof --format=esm --platform=browser --target=safari16.4 --outfile=web-sdk.bundle.js
```
The production rollout remains blocked until account separation, app entry,
verified login, and browser sync are actually exercised; no original local
books are moved as part of release.
