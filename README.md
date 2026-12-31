# <img src="assets/plugin.svg" width="36" height="36" alt=""> Redis Protobuf Decoder

在 DBX 里用自己的 `.proto` 把 Redis 二进制值解码为 JSON。可以先在工作台粘贴样本或读取文件，确认字段正确后，再把配置用于 Redis 值详情。

插件只读。DBX 提供原始字节，插件在本机解码，无需数据库密码，不另建 Redis 连接，不保存待解码数据。

[安装与选包](#选择安装包) · [试解码](#第一次试解码) · [接入 Redis](#在-redis-详情中解码) · [配置管理](#管理多套配置) · [常见问题](#常见问题) · [本地开发](#本地开发) · [发布历史](CHANGELOG.md)

## 选择安装包

**日常使用**请在 DBX 插件中心搜索「Redis Protobuf 解码器」，选择发布者 `q28` 的签名版本。安装后打开「Protobuf 解码配置」。运行插件无需单独安装 Go、Node.js、Java 或 `protoc`。

**开发与审核**使用 `.dbxp` 包。GitHub Release 提供未签名候选包，商店审核和签名单独进行。按 **DBX 实际运行架构** 选择文件，尤其注意 Apple Silicon 上运行的 DBX 是 ARM64 版还是 Intel 版。

| DBX 运行平台 | 安装包后缀 | [v0.2.1](https://github.com/Q28/dbx-redis-protobuf/releases/tag/v0.2.1) | [v0.3.0](https://github.com/Q28/dbx-redis-protobuf/releases/tag/v0.3.0) |
| --- | --- | --- | --- |
| Windows x64 | `-windows-x64.dbxp` | 有 | 有 |
| Windows ARM64 | `-windows-arm64.dbxp` | 无 | 新增 |
| macOS Apple Silicon | `-darwin-arm64.dbxp` | 有 | 有 |
| macOS Intel x64 | `-darwin-x64.dbxp` | 有 | 有 |
| Linux x64 | `-linux-x64.dbxp` | 无 | 新增 |
| Linux ARM64 | `-linux-arm64.dbxp` | 无 | 新增 |

[插件清单](manifest.json)要求 DBX ≥ 0.6.55。要在 Redis 详情中使用，还需确认宿主提供「解码 → 插件」入口。插件 ID 为 `io.github.q28.redis-protobuf`。

> [!NOTE]
> 本文对应 **v0.3.0**。本版支持定位 Proto 错误、逐处搜索 JSON，以及在导入配置和切换生效项前预览差异。各平台验证范围见[验证记录](VALIDATION.md)。

## 第一次试解码

不需要 Redis 连接或现成的 `.proto` 文件，也不用保存配置。

1. 打开「Protobuf 解码配置」。若已有配置，先用顶部「新建」创建一个空白草稿。
2. 在「Proto 文件」下点击「新增」，保留默认模板，点击「完成」。确认消息类型为 `Example`。
3. 在「待解码字节」选择 `Hex`，粘贴 `0A 02 48 69`，点击「试解码」。

看到 `{"value":"Hi"}` 就说明样本解码成功。下面四种写法表示完全相同的字节，可以用「转换为」逐一验证。

| 输入编码 | 可直接粘贴的样本 |
| --- | --- |
| Hex | `0A 02 48 69` |
| Base64 | `CgJIaQ==` |
| JSON 字节数组 | `[10,2,72,105]` |
| 十进制字节列表 | `10, 2, 72, 105` |

<details>
<summary>再试一个带包名和 64 位整数的例子</summary>

将下面的内容保存为 `sample.proto` 并导入空白配置。

```proto
syntax = "proto3";
package demo;

message Sample {
  int64 id = 1;
  string name = 2;
}
```

选择 `demo.Sample`，保持「自动识别 JDK byte[]」，输入 Hex `08 01 12 03 41 64 61` 或 Base64 `CAESA0FkYQ==`，应得到以下结果。

```json
{
  "id": "1",
  "name": "Ada"
}
```

`id` 是 `int64`，因此 JSON 中的 `"1"` 带引号。换成自己的消息类型时，也要换成对应的二进制样本。

</details>

## 在 Redis 详情中解码

1. **导入 Schema**。单个或多个独立文件用「导入 .proto」。有 `import` 依赖时用「目录」，保留相对路径。例如 `import "common/user.proto";` 需要选中包含 `common/` 的上级目录。
2. **选择消息类型**。选择写入 Redis 时使用的顶层消息，例如 `demo.Sample`。搜索只筛选列表，点击候选项或在只剩一项时按 Enter 才会切换。插件不会按 Key 猜测类型。
3. **核对样本**。保留「自动识别 JDK byte[]」，粘贴实际样本或点击「读取二进制」试解码。核对几个已知字段和值，Schema 不匹配时也可能得到看似正常的 JSON。
4. **保存并启用**。首次点击「保存并启用」。打开已有连接的 Redis 值详情，在「解码 → 插件」（Decode → Plugin）中选择本插件的 `Protobuf (active schema)` 解码器。

> [!IMPORTANT]
> 所有 Redis 详情共用一套生效配置。切换生效项或保存对生效配置的修改后，请在已打开的详情中重新选择解码器。仅切换工作台顶部的下拉框不会改变 Redis 的生效项。

### 输入编码、转换与包装

| 要做的事 | 使用哪个控件 | 示例 |
| --- | --- | --- |
| 告诉工作台怎样读取粘贴的文本 | 输入编码 | 粘贴 `CgJIaQ==` 后选 Base64 |
| 保留字节，换一种文本表示 | 转换为 | 将 `CgJIaQ==` 转成 Hex `0A 02 48 69`，保留解码结果 |
| 指定解码前是否去掉 Java 序列化外层 | 载荷包装 | 自动识别、原始 Protobuf、必须为 JDK byte[] |

自动识别仅支持独立序列化的 JDK `byte[]`。已知数据是裸消息时可选「原始 Protobuf」。任意 Java 对象、对象引用流、RDB DUMP、压缩或加密数据需先在插件外处理。

<details>
<summary>输入格式与边界</summary>

- Hex 每组必须是完整字节，允许连续书写、`0x` 前缀，以及空白、逗号、冒号或短横线分隔。Base64 使用标准字母表和正确的填充。
- JSON 数组和十进制列表接受 `-128` 到 `255` 的整数。转换输出统一为 `0` 到 `255`。十进制支持空白和中英文逗号，拒绝首尾逗号及 `8,,1` 这样的空项。
- JSON 数组模式也接受 `{"$class":"[B","$values":[10,2,72,105]}`。这是字节的文本表示，无需强制选择 JDK 包装。
- 留空按空消息处理。转换失败会保留原文和编码。二进制文件读取失败后，再次试解码会先询问是否使用原输入。

</details>

## 管理多套配置

每套配置独立保存 Schema、消息类型、载荷包装和「输出普通字段的默认值」选项。**顶部 Redis 状态栏**显示生效项，**试解码按钮旁**显示当前草稿使用的配置和消息类型。

| 操作 | 对 Redis 详情的影响 |
| --- | --- |
| 新建、复制、导入、选择配置或试解码 | 保持原生效项 |
| 编辑非生效配置并点击「保存」 | 仅保存这套配置 |
| 编辑生效配置并点击「保存」 | 更新所有详情使用的配置 |
| 点击「保存并启用」或「启用此配置」 | 确认切换后，所有详情共用新配置 |
| 删除配置 | 仅可删除非生效项。要删除生效项，先启用另一套 |

- **复用与迁移**。在「更多」中复制、重命名或导出配置。导出的 JSON 包含 Schema 源码，不含待解码数据。导入时粘贴 JSON 或读取文件，预览重名时分配的新名称，确认后创建草稿，再按需保存。导入和切换生效项时可并排核对配置名、消息类型、文件数、载荷包装和默认值输出。
- **撤销与切回**。「放弃修改」恢复当前配置的已保存内容。「更多 → 返回生效配置」切回 Redis 正在使用的配置。
- **多窗口冲突**。共用配置目录的窗口和插件进程可以分别新增配置。其他窗口修改了同一配置或切换生效项时，当前窗口保留草稿并暂停保存。要保留两份，选「复制为新草稿」再保存。要采用最新内容，选「重新载入」。

## 工作台操作

### 编辑 Schema

- 导入文件时可追加或替换。追加会拒绝同路径文件。`import` 只从导入的文件集和内置 `google/protobuf` 标准定义解析，不读取其他磁盘文件，也不联网。
- 停止编辑 400 毫秒后自动解析，也可手动刷新。首次解析仅有一个自定义消息且无内置消息时会自动选中。原类型消失后需重新选择。
- 编译错误包含文件和行列时，点击「定位错误」跳到相应位置。缺少依赖时先检查指出的 `import` 路径和导入目录。
- 点击顶部「Schema」收起或展开面板。在窄窗口中，可用它切换配置与试解码视图。

### 查看与复制 JSON

| 操作 | 快捷键或入口 |
| --- | --- |
| 试解码 | `Ctrl + Enter`，macOS 用 `⌘ + Enter` |
| 搜索 JSON | `Ctrl + F`，macOS 用 `⌘ + F` |
| 下一处 / 上一处 | `Enter` / `Shift + Enter`。`1/2 处 · 1 行` 表示同一行中有两处匹配 |
| 最大化 / 还原 | 结果区右上角的最大化按钮，按 `Esc` 还原。保留搜索和折叠状态 |
| 复制值、字段名、路径或节点 JSON | 右键字段或点击行号旁的「⋯」。数组路径包含下标，例如 `batteries[0].soc` |
| 复制完整结果 | 「复制 JSON」包含已折叠和屏幕外的内容 |

「复制值」复制字符串时去掉引号，「复制节点 JSON」保留引号和结构。复制完整 JSON、节点或配置超过宿主请求限制时，会尝试紧凑格式并提示。仍超限则停止复制，避免截断。

支持嵌套消息、`repeated`、`map`、`enum`、`oneof`、`bytes` 和 `Any`。64 位整数输出为字符串，`bytes` 输出为 Base64，枚举已知值显示名称。未知字段不进入 JSON。

## 常见问题

| 现象 | 排查方法 |
| --- | --- |
| 已安装，但 Redis 详情找不到解码器 | 确认 DBX 提供「解码 → 插件」，并核对插件是否已启用 |
| 只能看到截断的 Redis 预览 | 宿主不会把截断预览交给解码器。取得完整原始字节后，可在工作台用「读取二进制」试解码 |
| 试解码正确，Redis 详情仍显示旧结果 | 对比顶部生效项和试解码旁的消息类型。按需启用配置，再在已打开的详情中重新选择解码器 |
| JSON 缺字段或出现 `PROTOBUF_UNKNOWN_ONLY` | 顶层未知字段先核对消息类型，嵌套未知字段再查 Schema 版本。非空消息的顶层字段全部无法识别时，Redis 详情会报此错误。普通字段为零值时可勾选「输出普通字段的默认值」 |
| `JDK_HEADER`、`JDK_FORMAT` 或 `JDK_LENGTH` | 检查数据是否为完整的独立 JDK `byte[]`。裸消息请用「原始 Protobuf」 |
| `OUTPUT_LIMIT` 或 `RESPONSE_LIMIT` | 前者表示 JSON 超过 2 MiB，后者表示转义后的完整响应超过 8 MiB。可缩小样本或关闭默认值输出 |
| `BUSY` 或 `UPLOAD` | 等待其他编译或解码结束，再点「试解码」。分块不完整或过期时需要重新传输 |
| 加载配置失败，无法保存 | 仍可编辑、试解码和导出草稿。若 `profiles.json` 损坏，先修复文件或从备份恢复，再点击「重新加载配置」。已编辑的内容会保留为新草稿，无需重启插件 |

<details>
<summary>大小限制、存储路径与升级</summary>

| 项目 | 限制 |
| --- | --- |
| 单套 Schema | 最多 32 个文件，路径与源码合计不超过 512 KiB（UTF-8），编译超时 3 秒 |
| 配置名称 | 1–80 个 Unicode 码点，不重复，首尾无空白，不含控制字符 |
| 导入配置 / 配置集合 | 单份 JSON 最多 4 MiB，`profiles.json` 最多 32 MiB |
| 原始输入 / 解码结果 | Redis 原始值或工作台二进制输入最多 2 MiB，输出按紧凑 JSON 计算，另限 2 MiB |
| 消息深度 / 并发 | 根消息、嵌套消息和 `Any` 共用 64 层深度限制，同时最多处理两个编译或解码请求 |

工作台按原始字节数判断输入大小。Base64 与 Schema 合计接近 DBX 单次请求的 2 MiB 上限时，自动按每块最多 1 MiB 传输。分块仅暂存于内存，解码或取消后释放，未完成的传输 30 秒后清理。

配置和生效项保存在 `DBX_PLUGIN_DATA_DIR/profiles.json`。同目录的 `profiles.json.lock` 用于协调多个进程写入，保存完成后锁自动释放，文件会保留。宿主未指定目录时，使用系统用户配置目录下的 `dbx-redis-protobuf`。`npm run dev` 默认使用 `.tools/dev-data/`。

升级时若只有旧版 `active-profile.json`，插件会将它作为 `Default` 载入。首次成功保存后写入新文件，旧文件保留。保存失败不会替换内存中的生效配置，多配置文件读取失败时会阻止覆盖。

当前以已测试的 proto2 / proto3 行为为准，尚未覆盖全部 Editions 和自定义选项。解码 `Any` 内的 proto2 消息时仍需提供必填字段。

</details>

## 本地开发

使用 Node.js 22+ 和 Go 1.24+。CI 使用 Node.js 24 和 Go 1.27.4。请在仓库根目录执行命令，用 `npm ci` 安装锁定的 DBX CLI 0.1.10 和测试依赖。

```sh
npm ci
```

Windows x64 和 ARM64 可运行 `npm run setup:go`，校验 SHA-256 后将 Go 1.27.4 解压到 `.tools/`。脚本优先使用 `.tools/go`，再查找系统 PATH。macOS 和 Linux 请预先安装对应架构的 Go。

### 启动工作台

```sh
npm run dev
```

打开终端显示的本机地址，选择「Protobuf 解码配置」。默认端口为 `5190`。要验证 Redis 值详情，仍需在 DBX 桌面端安装目标平台的包并连接测试 Redis。

### 测试与打包

UI 测试使用项目内的 `.tools/browsers/`。Windows 优先使用已安装的 Microsoft Edge。若没有 Edge，在 PowerShell 中执行以下命令。

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.tools/browsers'
npx playwright install chromium --only-shell
```

macOS 或 Linux 在同一终端设置浏览器目录后安装 Chromium。Ubuntu 缺少系统依赖时，将第二条命令换成 `npx playwright install --with-deps chromium --only-shell`。

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/browsers"
npx playwright install chromium --only-shell
```

按顺序执行检查、构建和测试。UI 测试会启动 `npm run build` 生成的 Go 后端，修改后端后请重新构建。

```sh
npm run format:check
npm test
npm run build
npm run test:ui
npm run package
```

- `npm run format:check` 只检查格式，`npm run format` 使用 gofmt 和 Prettier 整理代码。范围见[构建脚本](scripts/run.mjs)。
- `npm test` 运行 Go 单元测试、`go vet` 和输入编码测试。UI 用例各自使用独立浏览器、后端和临时配置目录。单独验证多窗口冲突可运行 `node --test tests/ui/conflict.test.cjs`。
- `npm run package` 在 `dist/` 生成当前平台的 `.dbxp`。完整打包需目标平台的原生 Node.js 和 Go，Linux 使用 GNU 版 CLI，并需安装 `unzip`。本地试用时在允许未签名包的开发环境中导入。

<details>
<summary>源码导航</summary>

| 目录 | 主要内容 |
| --- | --- |
| [backend/](backend/) | Schema 编译、Protobuf 解码、配置持久化和 JSON-RPC |
| [ui/](ui/) 配置管理 | [工作台入口](ui/app.js)、[配置](ui/profiles.js)、[Schema 编辑](ui/schema.js)、[导入导出](ui/transfer.js) |
| [ui/](ui/) 试解码 | [输入转换](ui/input.js)、[解码传输](ui/decode.js)、[JSON 查看器](ui/viewer.js)、[国际化](ui/i18n.js) |
| [tests/](tests/) | 输入编码测试、工作台与真实 Go 后端的集成测试 |
| [scripts/](scripts/) | 工具链准备、格式化、构建与发布检查 |
| [third_party/dbx-plugin-sdk/](third_party/dbx-plugin-sdk/) 和 [assets/licenses/](assets/licenses/) | DBX SDK 与运行依赖许可文本 |

</details>

## 发布流程

1. 在 `dev` 开发和回归。[日常检查](.github/workflows/check.yml)在推送和 PR 时执行，涵盖格式、单元测试、竞态检测、UI 测试和各平台原生打包验证。用 `npm run release:check -- --matrix` 查看[目标平台](scripts/check-release.mjs)。
2. 发布前核对版本和[发布历史](CHANGELOG.md)，将通过检查的 `dev` 合并到 `main`，确认合并后的 CI 通过。各平台从干净提交执行 `npm run package` 和 `npm run release:check -- --artifact --smoke`。后者验证包内后端的初始化与解码，无需连接 Redis。另用 DBX 和测试 Redis 验证实际值详情。
3. 仅在核对过的 `main` 提交上创建版本标签并发布 GitHub Release。[发布工作流](.github/workflows/plugin-release.yml)会检查标签提交已进入 `main`，再调用固定提交的 DBX 复用工作流。
4. 对照 `release-candidates.json` 逐包核对 HTTPS 下载地址、大小和 SHA-256。把所有目标写入同一份 `candidates/io.github.q28.redis-protobuf.json`，按[商店贡献指南](https://github.com/t8y2/dbx-store/blob/main/CONTRIBUTING.md)提交一个审核 PR，等待维护者签名。下一轮开发前将 `main` 的发布改动同步回 `dev`。

<details>
<summary>为什么包内的 manifest.json 与源码不同？</summary>

[DBX CLI 0.1.10](https://github.com/t8y2/dbx/blob/333a92a09d5b3f17d3fc8447541b7147b6030de2/plugins/sdk/cli/src/lib.rs#L1013-L1026) 按 [dbx-plugin.toml](dbx-plugin.toml) 将通用后端入口改写为 `bin/<目标平台>/dbx-plugin-redis-protobuf`，仅 Windows 追加 `.exe`。

打包时还会省略 `entrypoints.backend` 的默认值 `protocol_versions: [1]` 和 `transport: "stdio-jsonl"`。[DBX 宿主](https://github.com/t8y2/dbx/blob/333a92a09d5b3f17d3fc8447541b7147b6030de2/crates/dbx-plugin-runtime/src/plugins/manifest.rs#L171-L200)读取时使用相同默认值。

</details>

[DBX Redis 解码接口](https://github.com/t8y2/dbx/blob/main/plugins/README.md#redis-value-codec-capability) · [Apache License 2.0](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)
