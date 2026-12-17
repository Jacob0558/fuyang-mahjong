# 素材与许可

- 游戏原创代码适用 [MIT 许可证](../LICENSE)。
- 牌面来自 [zddd312/mahjong-tiles 的预览图](https://github.com/zddd312/mahjong-tiles/blob/7629eeeba620ba9f0a98907bc40c0776523af989/preview.png)，原始来源和许可全文见 [TILES-LICENSE.txt](../TILES-LICENSE.txt)。原图每行 13 格，游戏只用前 34 种牌。手机端内嵌缩小的索引 PNG。
- 内置 WebSocket 库 ws 的版权和许可见 [server/vendor/ws/LICENSE](../server/vendor/ws/LICENSE)。其他可选依赖及其版本见 [package-lock.json](../package-lock.json)。
- 背景与标题位于 `miniprogram/assets/`，手机入口使用 `server/` 中的 WebP 版本。
- 配乐《颍水闲局》由 `miniprogram/music.js` 实时演奏。运行 `node build-sounds.js` 可以更新短音效。
- 报牌为 Windows 中文语音 Microsoft Huihui 的合成输出，经音高和时长处理。仓库不包含语音引擎或模型。原创代码的 MIT 许可不改变第三方素材各自的条款。

## 更换报牌

在 `miniprogram/assets/voice/` 内替换同名 MP3，然后重新构建网页并重启服务。报牌编号如下。

| 编号 | 内容 |
| --- | --- |
| 0–8、9–17、18–26 | 一至九万、一至九筒、一至九条 |
| 27–33 | 东风、南风、西风、北风、红中、发财、白板 |
| 34–39 | 碰、杠、胡啦、杠上开花、抢杠胡、扎杠胡 |

如需从头制作，在安装了中文语音包的 Windows 上，从项目根目录用 Windows PowerShell 执行 `tools/voice.ps1`。为 Python 安装 `numpy`、`praat-parselmouth` 和 `lameenc`，再执行 `python tools/expressive.py`。这会替换现有语音，请先备份。

如需重新生成手机牌面，安装依赖后运行 `node tools/pack-tiles.js`。
