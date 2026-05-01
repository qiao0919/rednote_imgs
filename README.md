# 小红薯图集收藏夹 🍓

一个可爱的浏览器插件：在小红书笔记页一键打包保存全部图片到本地。

## 功能

- 在任意小红书笔记页右下角显示一个粉色「🍓 收藏图集」浮动按钮
- 一键扫描笔记里所有轮播图，去重后批量下载
- 文件统一保存到 `下载/rednote_imgs/` 子目录
- 文件名格式：`<笔记链接>_<序号>.<扩展名>`，方便回到原笔记
- 顶部弹出可爱的粉色 toast 提示进度
- 工具栏弹窗显示总收藏数 / 上次保存的笔记链接

## 安装（Chrome / Edge / Arc 等基于 Chromium 的浏览器）

1. 打开浏览器，地址栏输入 `chrome://extensions/`（Edge 是 `edge://extensions/`）
2. 右上角打开「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选中本项目根目录 `rednote_img/`
5. 安装成功后，扩展列表会出现「小红薯图集收藏夹 🍓」

## 使用方式

1. 打开任意一篇小红书笔记，例如 `https://www.xiaohongshu.com/explore/xxxxxxxx`
2. 页面右下角会出现一个粉色的「🍓 收藏图集」按钮
3. 点一下，等待顶部的粉色提示告诉你「已收藏 N 张图」
4. 图片会保存在浏览器默认下载目录的 `rednote_imgs` 子文件夹里

## 文件命名约定

为了方便回溯笔记来源，文件名会把笔记链接「拍扁」成可作为文件名的形式：

```
原链接：https://www.xiaohongshu.com/explore/65abc123def
保存为：rednote_imgs/www.xiaohongshu.com_explore_65abc123def_01.jpg
        rednote_imgs/www.xiaohongshu.com_explore_65abc123def_02.jpg
        ...
```

回到原笔记的方法：把文件名里 `_01.jpg` 之类的尾巴去掉，再把 `_` 换回 `/`，前面补上 `https://`，就能直接打开原笔记。

## 文件结构

```
rednote_img/
├── manifest.json          # 插件清单 (Manifest V3)
├── background.js          # 处理下载请求的 service worker
├── content.js             # 注入按钮、扫描图片
├── content.css            # 浮动按钮 & toast 样式
├── popup.html / .css /.js # 工具栏弹窗
├── icons/                 # 16/48/128 px 图标
└── README.md
```

## 已知小提示

- 小红书是 SPA（单页应用），切换笔记后浮动按钮会自动跟随
- 如果某篇笔记的图片没识别到，多翻一次轮播让图片真正加载，再点按钮
- 图片下载若被浏览器的「每次询问保存位置」拦截，请去浏览器下载设置关掉这个开关
- 当前只下载图片；视频笔记的视频部分暂未支持

## License

MIT — 自由享用，做点可爱的事 💗
