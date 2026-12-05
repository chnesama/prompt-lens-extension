# 反推指令 · 使用说明

这套指令是插件的核心：插件负责把图片和这几份文件一起发给视觉模型，反推出来的好坏，绝大部分取决于这里写的内容。

| 文件 | 作用 | 谁用 |
|---|---|---|
| [system_prompt.txt](system_prompt.txt) | 系统指令（英文）：教模型怎么看图、怎么写提示词、按什么格式输出 | 每次请求都原样发送 |
| [user_message_template.txt](user_message_template.txt) | 和图片一起发送的用户消息，带尺寸、比例、观察重点等变量；另附 JSON 不合格时的修复消息 | 插件填好变量后发送 |
| [output_schema.json](output_schema.json) | 输出结构的 JSON Schema。所有字段都是必填，不用可为空的联合类型，OpenAI 严格模式和 Gemini 可以共用 | 插件传给接口，并在本地校验返回结果 |
| [示例输出_短靴.json](示例输出_短靴.json) | 按这套指令对 `boot.jpg` 写的标准答案，用作质量基准和接口联调的样例 | 开发与回归测试 |

## 和初版相比改了什么

1. **把目标写死。** 指令开头就告诉模型：提示词会交给**看不到原图**的生图模型，评判标准是“并排对比像不像”。
2. **看不准就给估计值，不再留空。** 镜头、光圈、光位一律用摄影术语给出最佳估计，真正拿不准的写进 `uncertain`，提示词正文保持肯定的语气。
3. **强制写出复刻最容易丢的东西：** 材质、尺度和年龄、哪个部位是哪种颜色、成对物体分别是哪一个、接触关系、被画面边缘裁掉的部分、能区分这件东西的细节。
4. **文字逐字照录，不翻译。** 海报复刻主要靠这一条。Nano Banana 和 GPT Image 渲染文字的能力很强，把原文给准就能还原。
5. **复制出去的内容直接就是生图描述。** 去掉了 `task: Describe…`、`output.type: prompt_only` 这类会误导生图模型的分析字段。
6. **尺寸和比例由插件计算后告诉模型**，不再让模型去猜。
7. **按图片类型套用观察清单：** 商品、人物穿搭、海报/设计、插画/3D、场景五类，默认自动识别。

## 复制时给用户的两种内容

- **复制提示词**：只取 `prompt` 字段。大多数时候用这个，Nano Banana 和 GPT Image 都能直接用。
- **复制 JSON**：完整对象去掉 `uncertain` 字段。Nano Banana 对结构化 JSON 提示词的理解也不错，适合想手动改某个字段（比如换颜色、换背景）再生成的情况。

## 不写插件也能先验证（M0）

1. 打开 Google AI Studio：把 `system_prompt.txt` 粘进 System instructions，上传一张图，在用户消息里按模板写上尺寸、比例和观察重点，比如：
   `Reverse-engineer this image into a replication prompt. Source image: 1200x1500 px, aspect ratio 4:5 (nearest common generation ratio: 4:5). Use 4:5 as aspect_ratio. Focus: auto`
2. 也可以在 ChatGPT 或任意 OpenAI 兼容的客户端里，把指令放在系统消息里试。
3. 只把返回结果里的 `prompt` 贴进 Nano Banana 和 GPT Image，**不上传原图**，比例设成同样的值，然后生成。
4. 对照原图逐条检查 `must_keep` 里列的要点，记下漏掉或画错的地方，再回来调整指令。

建议准备的样图：商品图 2 张（一张白底、一张场景图）、人物穿搭 2 张、含中文的海报 2 张、插画或 3D 图 1 张、其他场景 1 张，共 8 张。
