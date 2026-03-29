观星喵专属猫猫插画目录
========================

- 使用 0.png … 19.png（共 20 张），与 app.js 里 CAT_VARIANT_COUNT = 20 一致。
- 当前形象主题：占卜/招财猫立绘（Today's Fortune），每张为独立品种造型。

如何更新为你提供的照片
------------------------
1. 在电脑上准备好 **20 张 PNG**（建议透明或浅色底，竖图）。
2. 全部放进**同一个文件夹**。若需固定展示顺序，可把文件命名为 01.png、02.png … 20.png（脚本按**文件名排序**取前 20 张）。
3. 打开 PowerShell，执行：

   cd 你的项目\web\tools
   .\import-cat-assets.ps1 -SourceDir "你的图片文件夹完整路径"

   若不传 -SourceDir，脚本会尝试从 Cursor 素材目录读取（与本机 Cursor 工程路径一致时可用）。

4. 将更新后的 web 文件夹重新部署到 Netlify（拖拽或上传），朋友即可看到新猫图。

- 若某编号缺失，界面会回退加载 assets/cat-mascot.png。
