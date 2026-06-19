# MakerWorld Plus

MakerWorld Plus 是一個給 MakerWorld 使用者的 Chrome 擴充功能。

它會在你瀏覽模型、查看留言、回覆評論、檢查點數與禮品卡時，補上一些 MakerWorld 原本沒有或不夠方便的功能。

此版本由 Shuwn Hsu 維護，原始版本由 [Hollandje](https://chromewebstore.google.com/detail/makerworld-plus/fjcfegollialdnpliepnbemcdalciabf) 開發設計。此擴充功能與 Bambu Lab 無關。

想支持這個專案嗎？你可以免費 Boost 我在 MakerWorld 上的任一個作品。

[![Boost](README/boostButton.png)](https://makerworld.com/@Shuwn_Hsu/upload)

## 1.7 新增內容

這個版本主要改善留言回覆體驗：

- Comments 通知頁也能使用快速回覆。
- 內建快速回覆可以切換「本地語言」或「英文」。
- 可以新增最多 3 則自己的快速回覆內容。
- 自訂快速回覆有獨立設定頁。
- 設定頁會跟著目前 MakerWorld 語系顯示。
- 快速回覆按鈕排版更穩定，文字太長時會用 `...` 省略。
- 版本更新為 `1.7`。

## 你可以用它做什麼

### 更快回覆留言

在模型頁或 Comments 通知頁的留言輸入區附近，會出現快速回覆按鈕。點一下就會把文字填進留言框。

你可以：

- 使用內建的多語系快速回覆。
- 一鍵切換成英文快速回覆。
- 加入最多 3 則自己的常用回覆。

### 更容易看模型表現

在 MakerWorld 模型頁，MakerWorld Plus 會幫你整理一些常看的資訊：

- 下載與列印次數加總。
- 估算模型可能取得的點數。
- 估算點數大約能換多少禮品卡。
- 切換幣別，並記住你的選擇。

### 更方便整理留言

在留言區可以使用進階篩選，快速找到你想看的留言，例如：

- 有評分的留言。
- 有 Boost 的留言。
- 作者已回覆或尚未回覆的留言。
- 有圖片或沒有圖片的留言。

### 更清楚追蹤點數與禮品卡

在點數與兌換頁，可以看到距離下一張禮品卡還差多少點數。

在兌換紀錄頁，也可以把已處理的項目模糊標記，避免重複確認。

## 支援語言

MakerWorld Plus 會依照 MakerWorld 頁面的語言顯示內容。

目前支援：

- English
- 中文（簡體）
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

## 安裝方式

### 下載已封裝版本

1. 下載 [`makerworld-plus-1.7.zip`](https://github.com/shuwn/MakerWorld-Plus-RM/releases/download/V1.7/makerworld-plus-1.7.zip)。
2. 將 zip 解壓縮。
3. 打開 Chrome，進入 `chrome://extensions`。
4. 開啟右上角「開發人員模式」。
5. 點擊「載入未封裝項目」。

![Chrome extensions install](README/image-20260617175734942.png)

1. 選擇解壓後的 `makerworld-plus-1.7` 資料夾。
2. 回到 MakerWorld，重新整理頁面。

### 從原始碼打包

如果你是從 GitHub 下載原始碼，可以在此資料夾執行：

```sh
npm run package
```

完成後會產生：

- `dist/makerworld-plus-1.7.zip`
- `dist/makerworld-plus-1.7/`

## 如何設定自訂快速回覆

1. 點擊 Chrome 工具列上的 MakerWorld Plus 圖示。
2. 點擊右下角齒輪按鈕。
3. 在設定頁分別填入最多 3 則常用回覆。
4. 按下「儲存」。
5. 回到 MakerWorld 留言區，重新整理頁面後即可使用。

內建快速回覆的語言切換在留言區的快速回覆列中，點擊「文A」圖示即可在本地語言與英文之間切換。

## 隱私

MakerWorld Plus 會在你的瀏覽器本機運作。

它不會把你的留言、快速回覆內容、點數資料傳到其他伺服器。

會儲存在本機的內容包含：

- 你選過的幣別。
- 禮品卡紀錄的模糊標記。
- 你自訂的快速回覆內容。
- 內建快速回覆使用本地語言或英文的選擇。

## 如果功能沒有出現

可以先試這幾步：

1. 重新整理 MakerWorld 頁面。
2. 確認網址是 `makerworld.com` 或 `www.makerworld.com`。
3. 到 `chrome://extensions` 確認 MakerWorld Plus 已啟用。
4. 如果剛更新擴充功能，請先重新載入擴充功能，再刷新 MakerWorld。

MakerWorld 網站改版時，部分功能可能需要跟著更新。

## 版本

目前版本：`1.7`
