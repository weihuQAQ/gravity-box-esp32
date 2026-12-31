# 重力方盒 · Gravity Box

拖动窗口，52 个彩色方块会随惯性滑动、翻滚、碰撞。突然停下或反向拖动，看看它们怎样重新堆起来。

## 果冻球

[下载果冻球离线版](https://raw.githubusercontent.com/weihuQAQ/gravity-box-esp32/main/jelly-balls.html)并保存为 `jelly-balls.html`，或打开[网页版源码](web/jelly-balls)。5 个主球与 8 个填缝球会自动挤压回弹。可直接拖球、点「摇一摇」，也可打开独立小窗后摇动窗口。

[![ESP32 果冻球预览](wokwi/03-jelly-balls/preview.png)](wokwi/03-jelly-balls)

[ESP32 工程与接线说明](wokwi/03-jelly-balls)包含 MicroPython 程序和 Wokwi 电路图。用四向按键或 W、A、S、D 模拟摇动。

## 在电脑上玩重力方盒

1. [下载离线版](https://raw.githubusercontent.com/weihuQAQ/gravity-box-esp32/main/index.html)并保存为 `index.html`。也可以直接使用仓库根目录中的同名文件。
2. 用支持 WebGL 2 的桌面浏览器打开文件，点击右上角的「独立小窗」。
3. 抓住小窗顶部的系统标题栏，左右摇晃或向上提起再急停。全屏或最大化时，请先还原窗口。

调节面板可以改变方块数量（8–80）、灵敏度、重力和弹性。点击回转箭头可以重新撒入方块。碰撞音效默认关闭。

## 在 Wokwi 上运行

| 项目 | 仿真链接 | 操作 |
| --- | --- | --- |
| [重力方盒](wokwi/02-gravity-box) | [ESP32 + ILI9341](https://wokwi.com/projects/484887170983427073) | 启动后自动演示。点击方向按钮，或聚焦仿真区并使用 W、A、S、D。短按抛起，长按倾斜，松手后恢复向下的重力。 |
| [彩色旋转正方体](wokwi/01-color-cube) | [ESP32 + ILI9341](https://wokwi.com/projects/484885545223858177) | 在 main.py 开头设置六面颜色、棱线、背景和旋转速度。 |
| [果冻球](wokwi/03-jelly-balls) | [导入工程说明](wokwi/03-jelly-balls/README.md) | 点击方向按钮或按 W、A、S、D。短按摇动，长按倾斜。 |

三个工程都使用 MicroPython 和 320 × 240 的 ILI9341 彩屏。各目录内的 `diagram.json` 包含仿真接线，`main.py` 包含 SPI 驱动。前两个工程保留了原 Wokwi 模板中的 Adafruit SSD1306 驱动，当前彩屏程序没有调用它。

重力方盒浏览器版用 Three.js 绘制圆角方块，用 Planck 求解平面刚体碰撞。窗口速度的变化会产生反向惯性。ESP32 仿真版通过四向按键输入，使用方形碰撞边界和 8 个离散角度的图像模拟翻滚。它无法直接读取浏览器窗口的位置。仿真接线和性能尚未在实体开发板上验证。

## 构建与测试

直接运行根目录的 HTML 无须安装依赖。修改重力方盒网页源码后，在仓库根目录使用 Node.js 22 和 npm 重新生成离线版。

```sh
cd web
npm ci
npm run build
```

果冻球网页版无需安装依赖。在仓库根目录运行以下命令可重建并测试。

```sh
(cd web/jelly-balls && node build.mjs ../../jelly-balls.html && node test.mjs)
```

在仓库根目录用 Python 3 运行回归测试。重力方盒覆盖 12 个随机种子、共 3,420 帧。果冻球检查默认尺寸、四向摇晃、回弹、边界、屏幕绘制及按键接线。

```sh
python3 -m unittest discover -s tests
```

重力方盒网页依赖的版本记录在 [package-lock.json](web/package-lock.json) 中。离线 HTML 末尾附有 Three.js 和 Planck 的许可声明。
