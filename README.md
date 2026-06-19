# MakerWorld Plus（重建版）

MakerWorld Plus 是一個 Chrome 擴充功能，用來強化 [MakerWorld](https://makerworld.com/) 的瀏覽、留言、統計與多國語系使用體驗。

原始版本由 [Hollandje](https://chromewebstore.google.com/detail/makerworld-plus/fjcfegollialdnpliepnbemcdalciabf) 開發設計；此重建版本由 Shuwn Hsu 維護，重點放在多語系、地區路徑支援與可維護的本機功能。

此擴充功能與 Bambu Lab 無關，屬於個人專案。

想支持我這個 Project 嗎？你可以免費 Boost 我在 MakerWorld 上的任一個作品！

[![boostButton](README/boostButton.png)](https://makerworld.com/@Shuwn_Hsu/upload)

## 主要功能

- 在模型頁顯示下載與列印次數加總。
- 估算模型可取得的點數、Boost 點數與禮品卡價值。
- 支援幣別切換並記住上次選擇。
- 在留言區加入進階篩選，例如評分、Boost、作者回覆與圖片條件。
- 在留言輸入區加入快速回覆按鈕。
- 在點數與兌換頁顯示禮品卡進度。
- 在兌換紀錄頁可將已處理的禮品卡模糊標記。
- 在資料分析頁加入回到模型頁的連結。
- 所有資料皆在本機上處理。

## 支援語系

- English
- 中文（簡体）
- 中文（繁體）
- Deutsch
- Français
- Italiano
- Español
- 日本語
- 한국어
- Svenska
- Português
- Русский

支援 MakerWorld 常見地區路徑，例如 `/en/`、`/zh/`、`/zh-tw/`、`/de/`、`/fr/`、`/it/`、`/es/`、`/ja/`、`/ko/`、`/sv/`、`/pt/`、`/ru/`。

## 安裝方式

### 使用已封裝版本

1. 下載 [`makerworld-plus-1.7.zip`](https://github.com/shuwn/MakerWorld-Plus-RM/releases/download/V1.7/makerworld-plus-1.7.zip)。
2. 將 zip 解壓縮。
3. 打開 Chrome，進入 `chrome://extensions`。
4. 開啟右上角「開發人員模式」。
5. 點擊「載入未封裝項目」。

![image-20260617175734942](README/image-20260617175734942.png)

1. 選擇解壓後的 `makerworld-plus-1.7` 資料夾。
2. 開啟 MakerWorld 頁面後，擴充功能會自動運作。

### 從原始碼封裝

在此資料夾執行：

```sh
npm run package
```

封裝完成後會產生：

- `dist/makerworld-plus-1.7.zip`
- `dist/makerworld-plus-1.7/`

`dist/makerworld-plus-1.7.zip` 可用於 Chrome Web Store 上傳；若要私下測試，請解壓後用「載入未封裝項目」安裝。

## 使用方式

### 模型頁

開啟 MakerWorld 模型頁後，擴充功能會自動偵測頁面並加入可用功能。你可能會看到：

- 下載總和
- 點數估算
- 禮品卡價值估算
- 進階留言篩選
- 快速回覆按鈕
- 模型作者本人才看得到的資料統計按鈕

### 留言區

在留言輸入區附近會出現快速回覆按鈕。點擊文字後會自動填入留言輸入框，再依 MakerWorld 原本流程送出即可。

進階篩選可用來篩選：

- 星等
- 是否有 Boost
- 作者是否已回覆
- 是否包含圖片

### 點數與兌換頁

在點數或禮品卡兌換相關頁面，擴充功能會顯示目前點數距離下一張禮品卡還差多少。

在兌換紀錄頁，可以使用按鈕將已處理項目模糊標記，狀態會儲存在本機。

### Popup

點擊 Chrome 工具列上的 MakerWorld Plus 圖示會開啟 Popup。

Popup 會依目前 MakerWorld 分頁的語系顯示內容，例如在 `/zh-tw/` 頁面會顯示繁體中文。若目前分頁不是 MakerWorld，則會使用瀏覽器語言。

Popup 內有兩個 Boost 按鈕：

- 維護者：Shuwn Hsu
- 原作者：Hollandje

快速回覆列的 `EN` / `本地` 按鈕可切換內建快速回覆使用英文或本地語言。

Popup 右下角的齒輪按鈕可開啟快速回覆設定頁，設定最多三則自訂快速回覆。

## 隱私與資料

此擴充功能不使用背景服務工作者，也不會發送 `fetch`、`XMLHttpRequest` 或 `WebSocket` 外部請求。

Popup 會使用 `chrome.tabs.query` 讀取目前分頁 URL，用來判斷應顯示哪個 MakerWorld 語系。

設定頁與 Content script 會使用 `chrome.storage.local` 儲存與套用自訂快速回覆內容。

本機儲存資料包含：

- `selectedCurrency`：上次選擇的幣別。
- `blurredGiftCards`：兌換紀錄頁的模糊標記狀態。
- `customQuickReplies`：最多三則自訂快速回覆內容。
- `quickReplyLanguage`：內建快速回覆使用本地語言或英文。

## 疑難排解

如果功能沒有出現：

1. 重新整理 MakerWorld 頁面。
2. 確認網址是 `makerworld.com` 或 `www.makerworld.com`。
3. 到 `chrome://extensions` 確認 MakerWorld Plus 已啟用。
4. 若剛更新擴充功能，請重新載入擴充功能後再刷新 MakerWorld。

MakerWorld 的頁面結構使用大量 `mw-css-*` 產生式 class name。如果 MakerWorld 改版，部分功能可能需要跟著更新 selector。

## 版本

目前版本：`1.7`
