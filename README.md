# Discord Google Translate Overlay

Chrome / Chromium 扩展。自动翻译 Discord 网页版聊天消息，用黄色在原文下方显示译文。默认目标语言为简体中文，默认跳过私信。

## 安装或更新

1. 克隆仓库或下载并解压 ZIP，确认项目目录里能直接看到 `manifest.json`。
2. 打开 Chrome 的 `chrome://extensions`，开启右上角的开发者模式。
3. 首次安装时，点击「加载已解压的扩展程序」，选择解压目录。
4. 从旧版更新时，将新版文件覆盖到原扩展目录，再到扩展管理页点击重新加载。沿用原目录可保留扩展 ID 和本地数据。也可以在旧版完整设置中导出备份，再导入到新目录安装的扩展。
5. 刷新已打开的 Discord 标签页。

## 设置及缓存

- 工具栏弹窗可选目标语言、切换私信翻译。
- 完整设置支持服务器和频道白名单、黑名单，以及清空缓存和导入、导出 JSON 备份。
- 待翻译的消息正文会发送给 Google Translate。翻译结果及其原文作为缓存键保存在浏览器本地，缓存有效期为 90 天。导出备份包含这些缓存内容。
- 旧版的 `translationCache` 单对象会迁移到现有分片中。若同一条译文同时存在于两处，保留时间戳较新的记录。
- Discord 页面结构或 Google 的非官方翻译接口变动时，可能需要维护扩展。

## 开发

在扩展根目录运行 `node --test`，无需安装 npm 依赖。

- `src/content.js` / `src/content.css` 负责增量发现消息和呈现译文。
- `src/background.js` 发起翻译请求，合并同时进行的相同请求。
- `src/cache-runtime.js` / `src/cache.js` 管理缓存读写、迁移和备份。
- `src/settings.js` 供内容脚本、后台和设置界面共用。
