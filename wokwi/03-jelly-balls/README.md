# 果冻球 · ESP32 + ILI9341

![从桌面 MicroPython 模拟 SPI 输出还原的画面](preview.png)

5 个大小略有差别的主球和 8 个填缝球会缓慢移动、挤压和回弹。尺寸、颜色和初始位置取自[网页版](../../jelly-balls.html)的 4∶3 默认场景。

## 运行

1. 在 Wokwi 新建 [ESP32 MicroPython 项目](https://wokwi.com/projects/new/micropython-esp32)。
2. 用同目录的 `diagram.json` 和 `main.py` 替换模板文件。添加 `jelly.py`，确保它与 `main.py` 在同一级。无需第三方库。
3. 启动后点击四向按键，或点一下仿真区域，用 W、A、S、D 分别向上、左、下、右摇动。点按给球一次冲量，按住持续倾斜，松开后逐渐恢复漂动。

网页版支持摇动桌面窗口。Wokwi 中的 ESP32 无法取得桌面窗口坐标，使用 GPIO 按键触发。当前程序没有接入实体加速度计。

## 接线与参数

| 器件 | ESP32 引脚 |
| --- | --- |
| ILI9341 VCC、LED、GND | 3V3、3V3、GND |
| CS、D/C、RST | GPIO 5、2、4 |
| MOSI、SCK | GPIO 23、18 |
| 上、左、下、右 | GPIO 32、33、25、26，按下接地，内部上拉 |

- 在 `jelly.py` 调整 `DRIFT`、`KICK` 和 `COLORS`，分别控制静置速度、按键冲量和各球的 RGB 颜色。
- `jelly.py` 计算球心、软碰撞和共享曲面。主球用 36 个方向采样轮廓，填缝球用 24 个。每帧推进两个 1/30 秒的模拟步。
- `main.py` 用 MicroPython Viper 绘制带高光的三角扇。320 × 240 横屏中有 288 × 216 的活动区，按 18 行发送 RGB565 像素，显示缓冲区占 10,368 字节。几何与纹理尺寸和 Viper 中的常数配套使用。
- 使用带 Xtensa Viper 支持的 ESP32 MicroPython 1.21。桌面端使用模拟按键与 SPI 检查过启动、输入及渲染。预览来自模拟 SPI 数据，实际帧率取决于仿真或开发板，尚未在实体屏幕上测量。
