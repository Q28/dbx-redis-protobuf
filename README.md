# Redis Protobuf Decoder

面向 DBX 的通用 Redis Protobuf 只读解码插件。导入自己的 `.proto` 文件，选择消息类型后，可在 Redis 值详情直接查看 JSON，也可在独立工作台粘贴字节或读取二进制文件试解码。

当前开发版本为 **v0.3.0（未发布）**，在 `dev` 分支新增 Windows ARM64、Linux x64 和 Linux ARM64 构建目标。已发布的 [v0.2.1](https://github.com/Q28/dbx-redis-protobuf/releases/tag/v0.2.1) 提供 Windows x64、macOS Apple Silicon 和 macOS Intel x64 三种安装包。

发布者为 `q28`，插件 ID 为 `io.github.q28.redis-protobuf`。GitHub Release 提供未签名审核包，日常使用请从 DBX 插件中心安装已签名版本。

[发布历史与升级说明](CHANGELOG.md) · [验证记录](VALIDATION.md)

## 已实现能力

- 导入单个或多个 .proto，或导入目录并保留相对 import 路径；支持新增和编辑文件。
- 支持保存多套命名配置，独立管理每套的 Schema、消息类型、包装模式和默认值选项。
- 导入的消息和内置依赖分组展示。存在多个候选类型时需手动选择，标准 google/protobuf 定义离线可用。
- 使用标准 Protobuf 库解析嵌套消息、repeated、map、enum、oneof、bytes 和 Any。
- 自动识别独立 JDK 序列化 byte[]，也可明确选择原始 Protobuf 或强制 JDK 包装。
- 64 位整数输出为字符串，bytes 输出为 Base64；可选择输出普通字段默认值。
- Redis `redis/codec/decode` 接入；原生后端无需另建 Redis 连接，无需接收数据库密码。
- 独立工作台支持 Hex、Base64、JSON 字节数组、有符号十进制字节列表和二进制文件。
- 中英文、明暗主题和窄窗口布局；待解码载荷仅在内存中处理。

## 在 DBX 中安装使用

1. 在 DBX 插件中心安装正式版本。试用当前源码时，先按下文在目标平台构建，再在开发环境允许安装未签名开发包，从 `dist/` 导入与 DBX 架构匹配的 `.dbxp`。
2. 从插件入口打开“Protobuf 解码配置”。
3. 在 Schema 面板导入 `.proto`。多层 import 建议使用「目录」，相对路径必须与 import 语句一致。
4. 等待自动解析，选择消息类型和包装模式，首次保存点击「保存并启用」。
5. 打开已有 Redis 连接的值详情，在 Decode → Plugin 中选择 `Protobuf (active schema)`。
6. 修改配置后，在原值详情中重新选择解码器，确保使用新配置。

Manifest 声明 DBX >=0.6.55；还需要宿主实际提供 Redis Plugin Decode 视图。旧版 DBX 即使可以安装插件，也可能没有该入口。插件使用 DBX 提供的原始字节；截断的预览不会交给解码器。

## 多套 Schema 配置

所有 Redis Protobuf 视图共用一个生效配置。顶部 Redis 状态栏显示生效配置，试解码按钮旁显示工作台使用的配置和消息类型。切换下拉框只载入待编辑配置，不影响 Redis。插件不会根据 Key 猜测类型，也不会回写 Redis。

- 使用「新建」从空白开始，或通过「更多」复制当前编辑内容、重命名、导入、导出或删除配置。名称不能重复，删除生效项前需先启用另一套配置。
- 修改生效配置后点击「保存」会同步更新 Redis 使用的配置。编辑其他配置时，「保存」只保存内容。「保存并启用」或「启用此配置」在切换前显示当前生效项、目标配置全名、消息类型和文件数。确认后所有 Redis 详情共用新配置。
- 「预览导入」会显示同名配置的原名和自动分配的新名称。取消可返回修改 JSON，确认后只创建草稿，已有配置和 Redis 生效项保持不变。
- 多个窗口共用同一插件后端时，如果其他窗口修改了正在编辑的配置或 Redis 生效项，当前窗口会保留草稿并暂停保存。选择「重新载入」可读取最新内容。若要保留修改，先选「复制为新草稿」，再点「保存」，Redis 仍使用原生效项。
- 首次读取配置失败时，仍可编辑和试解码，保存按钮暂时禁用。点击「重新加载配置」重试。已编辑的内容会保留为新草稿，重名时自动添加数字后缀。没有修改时直接载入生效配置。
- 「放弃修改」恢复正在编辑的配置。「更多」中的「返回生效配置」会切回 Redis 使用的配置。存在未保存修改时会先请求确认。
- 「导出配置」展示当前配置的 JSON，可复制并保存到本地。JSON 包含 Schema 源码，不含待解码载荷。「导入配置」支持粘贴或读取不超过 4 MiB 的 JSON 文件。和直接导入一样，内含的 Schema 最多 32 个文件，路径和源码的 UTF-8 字节总计不超过 512 KiB。导入失败时按提示检查大小、JSON 语法、配置版本、必填字段和消息类型，当前配置保持不变。同名时自动添加数字后缀，导入成功后仍需保存。
- 导入更多 `.proto` 时可选追加或替换。追加时同路径文件会被拒绝。新增文件时，模板会避开草稿中已用的 `Example`、`Example2` 等名称。点击文件旁的编辑按钮修改源码或路径，修改直接进入草稿。
- 停止输入 400 毫秒后自动解析，也可点击刷新按钮重新解析。初次解析只有一个自定义消息且没有内置消息时会自动选中。编辑或替换文件后会保留原类型，若原类型消失，即使只剩一个候选也需要手动选择。

## 工作台快捷操作

- 编译错误带有文件路径、行号和列号时，点击「定位错误」会打开草稿中的对应文件并定位光标。缺少依赖时会定位到引用它的 `import`，不会改写路径或保存文件。

- 点击顶部「Schema」折叠或展开配置面板。窄窗口中用它切换配置和试解码视图。
- 搜索消息类型支持部分名称和大小写混合输入。搜索只筛选列表，提示中会显示试解码仍使用的类型。点击候选项或在仅剩一个匹配项时按 Enter 切换。重复选中当前类型会保留解码结果和搜索位置。将配置改回已保存的内容后，未保存提示会消失。
- 用「输入编码」指定如何读取现有文本。用「转换为」在 Hex、Base64、JSON 字节数组、十进制字节列表之间转换，原始字节和解码结果保持不变。转换失败保留原文和编码。数组和十进制列表输出 0–255 的无符号字节。
- 按 Ctrl + Enter 试解码。窄窗口中，结果被遮挡时会自动滚动到 JSON 正文，失败时回到输入区。修改输入会清除旧结果和提示。保存或启用相同解码参数时保留结果。
- JSON 支持逐个折叠对象和数组、整体折叠和展开。按 Ctrl + F 搜索，Enter 和 Shift + Enter 逐处前后跳转。搜索 `XYZ XYZ` 中的 `XYZ` 时，`1/2 处 · 1 行` 表示两处匹配在同一行，当前高亮第一处。macOS 可用 Command 替代 Ctrl。
- 点击结果区右上角的最大化按钮，让 JSON 占满工作台。再次点击或按 Esc 还原，保留搜索和折叠状态。
- 右键点击字段或点击行号旁的「⋯」，可复制值、字段名、路径（如 `batteries[0].soc`）或完整节点 JSON。复制字符串值时不带引号，复制节点时保留 JSON 格式。数组元素没有字段名，可复制含下标的路径。
- 「复制 JSON」包含折叠和视口外的全部内容。复制完整 JSON、节点或配置时优先保留缩进。若宿主的 UTF-8 请求超过 2 MiB，会尝试紧凑格式并提示；仍超限时停止复制，不截断数据。空字符串可用「复制节点 JSON」复制为 `""`。
- 读取二进制文件失败时保留原输入和编码。再次点击试解码或按 Ctrl + Enter 需要确认使用原输入。编辑文本、清空输入或成功载入新文件后无需确认。
- 工作台检测到顶层未知字段时会提示核对消息类型。子消息、列表元素、map 消息值或 Any 内部出现未知字段时，会提示核对 Schema 版本。两层都有未知字段时会同时提示，保留可解析的 JSON。未出现提示并不保证类型正确。

## 五分钟示例

导入 `sample.proto`：

```proto
syntax = "proto3";
package demo;

message Sample {
  int64 id = 1;
  string name = 2;
}
```

选择 `demo.Sample`，包装保持“自动识别”。在试解码区选择 Hex，输入：

```text
08 01 12 03 41 64 61
```

应得到：

```json
{
  "id": "1",
  "name": "Ada"
}
```

Hex 支持连续字节、`0x` 前缀，以及空白、逗号、冒号或短横线分隔的完整字节组。每组必须包含偶数个十六进制数字。负数字节请选十进制或 JSON 数组模式。

输入框为空时，示例随编码切换。使用「新增」的默认 `Example` 模板时，输入 Hex `0A 02 48 69`、Base64 `CgJIaQ==`、JSON 数组 `[10, 2, 72, 105]` 或十进制 `10, 2, 72, 105` 都能解出 `{"value":"Hi"}`。自己的 Schema 需配套使用对应的载荷。十进制支持空白、换行和中英文逗号分隔，拒绝首尾逗号及 `8,,1` 等含空项的输入。完全留空仍表示空消息。

上方包含 `Ada` 的完整示例对应 Base64 `CAESA0FkYQ==` 和 JSON 字节数组 `[8,1,18,3,65,100,97]`。JSON 数组模式也接受 `{"$class":"[B","$values":[...]}` 形式的字节表示，它只用于字节数组输入。

## 构建与开发

运行已打包插件无需安装 Node.js、Go、Java 或 protoc。开发需要 Node.js 22+ 和 Go 1.24+。CLI 和浏览器测试依赖固定在 package-lock.json；不要使用全局 CLI 0.1.9 打包此插件，它不识别 capabilities。

### 选择安装包

以下是开发分支的构建目标。六个目标共用插件 ID、配置格式和解码逻辑。每个包只包含对应平台的后端，按 DBX 运行架构选择。

| DBX 运行平台 | 安装包文件名后缀 |
| --- | --- |
| Windows x64 | `-windows-x64.dbxp` |
| Windows ARM64 | `-windows-arm64.dbxp` |
| macOS Apple Silicon（M 系列原生版） | `-darwin-arm64.dbxp` |
| macOS Intel x64 | `-darwin-x64.dbxp` |
| Linux x64 | `-linux-x64.dbxp` |
| Linux ARM64 | `-linux-arm64.dbxp` |

DBX CLI 0.1.10 按宿主平台打包，需在对应系统和架构上使用原生 Node.js 和 Go。交叉编译可检查后端，但完整打包仍需目标宿主或对应的 CI runner。Linux 使用 GNU 版 CLI，安装包校验需要 `unzip`。

### 本地构建

macOS 和 Linux 请先安装对应架构的 Go。Windows x64 和 ARM64 可先运行 `npm run setup:go`，将经 SHA-256 校验的 Go 1.27.4 解压到项目的 `.tools/`，不修改系统 PATH。测试与构建优先使用本地 `.tools/go`，否则使用 PATH 中的 Go。

在本目录执行以下命令。首次运行 UI 测试前，macOS 请在 `npm ci` 后执行 `npx playwright install chromium --only-shell`，Ubuntu 可执行 `npx playwright install --with-deps chromium --only-shell`。

```sh
npm ci
npm run format:check
npm test
npm run build
npm run test:ui
npm run package
```

提交前运行 `npm run format` 自动整理代码。`npm run format:check` 只检查文件，有差异时返回非零退出码。GitHub Actions 在测试前执行同一项检查。

- Go 使用 `gofmt`，范围为 `backend/`，跳过本机的 `local_*_test.go`。
- Prettier 处理 `ui/` 的 JavaScript、HTML 和 CSS，以及 `tests/` 的 CJS 和 `scripts/` 的 MJS 文件。使用 UTF-8、LF、两空格缩进，目标行宽 100，JavaScript 优先使用单引号并保留分号。
- PowerShell 脚本按 `.editorconfig` 使用四空格缩进。格式化命令不处理 PowerShell、第三方 SDK 或构建产物。

Windows 上的 UI 测试优先使用已安装的 Microsoft Edge。没有 Edge 时，在 PowerShell 中执行以下命令安装 Playwright Chromium。

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.tools/browsers'
npx playwright install chromium --only-shell
```

开发宿主：

```powershell
npm run dev
```

打开终端输出的本机地址，选择“Protobuf 解码配置”。默认端口 5190，冲突时由 CLI 分配。开发宿主启动与沙箱内试解码已验证，它不能替代真实桌面安装与 Redis 联调。

## 保存位置和处理限制

- 每套配置最多 32 个 Schema 文件，路径与源码合计最多 512 KiB。导入、重命名和保存时，配置名须为 1–80 个 Unicode 码点，首尾不能有空白，不能含换行等控制字符。导入未提供名称的配置时仍会自动命名。
- Redis 原始值、手动试解码的二进制输入和输出 JSON 各自最多 2 MiB。
- DBX Go SDK 另有 8 MiB 的完整 JSON-RPC 响应限制。大量 `&`、`<` 或 `>` 经转义后可能触发此限制。工作台和 Redis 详情会返回 `RESPONSE_LIMIT`，可尝试缩小输入或关闭普通字段默认值输出。
- 工作台按原始字节数判断输入上限。若 Base64 和 Schema 合并后接近 DBX 的 2 MiB 单次请求上限，工作台会按每块最多 1 MiB 自动传输，再用当前配置解码。分块仅在插件内存中暂存，解码或取消后释放，未完成的传输 30 秒后清理。
- Protobuf 消息解码深度上限为 64，根消息、Any 包装与内嵌消息共用该上限。列表和 map 中的每个消息按各自路径计数。Any 内的 proto2 必填字段同样需要完整。最多同时执行两个编译或解码请求。
- Schema import 仅从导入的虚拟文件集和内置标准定义读取，不访问外部文件或网络。
- 配置集合及生效项保存在 `DBX_PLUGIN_DATA_DIR/profiles.json`，文件上限 32 MiB。首次升级时如只有旧版 `active-profile.json`，会以 `Default` 载入，首次成功保存时写入新文件，保留旧文件。
- 宿主未提供数据目录时，使用系统用户配置目录下的 `dbx-redis-protobuf`；通过 npm run dev 启动时使用 .tools/dev-data。
- 不保存待解码载荷，不写 Redis，不上报遥测。
- JDK 支持仅限独立序列化 byte[]；不支持任意 Java 对象、对象引用流、RDB DUMP 包装、压缩或加密格式。
- 重复的普通单值字段按 Protobuf 规则合并，未知字段不进入 JSON。若非空消息的顶层字段全部无法识别，Redis 详情会提示 `PROTOBUF_UNKNOWN_ONLY`，请核对生效配置的 Schema 和消息类型。合法空消息、显式零值及已知与未知字段混合的消息仍可解码。
- Redis 详情中的插件错误保留错误码并附中文说明。工作台试解码按界面语言显示提示。
- 没有 Schema 无法可靠恢复字段名和语义；错误 Schema 仍可能解析成功。
- 当前依赖支持的 proto2/proto3 行为以测试为准，暂不承诺全部 Editions 和自定义选项扩展格式。

保存失败不会替换内存中的生效配置。若旧版单配置损坏，可重新导入并保存。若多配置文件读取失败，插件会提示错误并阻止覆盖，需先修复或从备份恢复文件，再重启插件。

## 验证

`npm test` 包含 Go 单元测试、静态检查和输入编码测试。运行 `npm run build` 后，用 `npm run test:ui` 执行全部工作台用例。每个用例独立启动浏览器、Go 后端和临时配置目录，双窗口用例中的页面共享同一后端。也可单独执行某组，例如 `node --test tests/ui/conflict.test.cjs`。

测试报告和验证边界见 [VALIDATION.md](VALIDATION.md)。测试截图位于 test-results，不参与发布。

## 开发分支与发布流程

日常开发和回归测试在 `dev` 分支进行。准备发布时，将通过检查的 `dev` 合并到 `main`，核对版本、发布历史及合并后的 CI 结果。只在已核对的 `main` 提交上创建版本标签并发布 GitHub Release。发布工作流会检查标签提交是否已进入 `main`。

发布工作流完成后，逐个平台核对安装包、大小和 SHA-256。将所有目标放入同一份 `candidates/<插件 ID>.json`，向 dbx-store 提交一个审核 PR，交由商店维护者签名。下一轮开发先将 `main` 的发布改动同步回 `dev`。

## 官方商店发布前

1. 确定稳定插件 ID 和 publisher，同步 manifest.json、backend/main.go 及 workbench contribution ID。
2. 将 source 和 homepage 指向公开源码仓库，在商店候选信息中填写许可证 `Apache-2.0`。
3. 在目标 DBX 版本安装最终候选包，使用测试 Redis 验证 String 及需要支持的集合成员详情。
4. 运行 `npm run release:check` 核对正式身份、版本和源码地址。各目标平台分别从干净提交执行 `npm run package` 和 `npm run release:check -- --artifact --smoke`。校验覆盖元数据、清单、UI、后端构建提交和系统架构。`--smoke` 会启动刚构建的后端，使用临时配置完成初始化和 Redis 值解码，无需连接 Redis。发布时另检查 Release 标签、触发提交及检出提交是否一致。
5. 确认 GitHub Release 已包含各平台的未签名 `.dbxp` 和汇总的 `release-candidates.json`。将清单中的相对文件名解析为本版本的完整 HTTPS 下载地址，逐包核对摘要和大小。
6. 按 dbx-store 的贡献指南提交候选信息，等待维护者审核和仓库签名。

[日常检查](.github/workflows/check.yml)和[发布工作流](.github/workflows/plugin-release.yml)共用[平台清单](scripts/check-release.mjs)，可用 `npm run release:check -- --matrix` 查看。推送和 PR 只做构建与验证。发布工作流调用固定提交的 DBX CLI 0.1.10 复用工作流，汇总所有目标的候选信息。

源码清单中的 `bin/dbx-plugin-redis-protobuf` 是通用入口。[DBX CLI 打包时](https://github.com/t8y2/dbx/blob/333a92a09d5b3f17d3fc8447541b7147b6030de2/plugins/sdk/cli/src/lib.rs#L1023-L1026)根据 `dbx-plugin.toml` 写入 `bin/<目标平台>/dbx-plugin-redis-protobuf`，仅 Windows 追加 `.exe`。

源文件 `manifest.json` 在 `entrypoints.backend` 中显式声明了 `protocol_versions: [1]` 和 `transport: "stdio-jsonl"`。[DBX CLI 0.1.10 打包时](https://github.com/t8y2/dbx/blob/333a92a09d5b3f17d3fc8447541b7147b6030de2/plugins/sdk/cli/src/lib.rs#L1013-L1022)会省略这两个默认值。[DBX 宿主](https://github.com/t8y2/dbx/blob/333a92a09d5b3f17d3fc8447541b7147b6030de2/crates/dbx-plugin-runtime/src/plugins/manifest.rs#L171-L200)读取包内清单时会使用相同的默认值。

## 目录

- `backend/`：原生解码、Schema 编译、配置持久化和 JSON-RPC。
- `ui/` 中的 `app.js` 负责初始化和界面交互。配置、Schema 编辑和配置交换分别由 `profiles.js`、`schema.js` 和 `transfer.js` 管理。输入转换、解码传输和结果查看分别由 `input.js`、`decode.js` 和 `viewer.js` 管理。文案与错误翻译集中在 `i18n.js`。
- `scripts/`：构建、运行、工具链准备和发布检查。
- `third_party/dbx-plugin-sdk/`：保留许可文本的 DBX SDK。
- `assets/licenses/`：安装包运行依赖的许可文本。
- `tests/`：输入编码及 UI 与真实 Sidecar 的集成测试。
- `.tools/`、`.dbx-dev/`、`bin/`、`dist/`：本机产物，已忽略。

插件源码采用 [Apache License 2.0](LICENSE)。依赖组件的许可证见[第三方声明](THIRD_PARTY_NOTICES.md)。

[DBX Redis 解码接口](https://github.com/t8y2/dbx/blob/main/plugins/README.md#redis-value-codec-capability) · [官方商店贡献指南](https://github.com/t8y2/dbx-store/blob/main/CONTRIBUTING.md)
