# Redis Protobuf Decoder

面向 DBX 的通用 Redis Protobuf 只读解码插件。导入自己的 `.proto` 文件，选择消息类型后，可在 Redis 值详情直接查看 JSON，也可在独立工作台粘贴字节或读取二进制文件试解码。

首发候选版本为 **0.1.0，支持 Windows x64**。发布者为 `q28`，插件 ID 为 `io.github.q28.redis-protobuf`。已验证 DBX CLI 开发宿主和解码接口，桌面版 Redis 值详情尚待实机验证。

## 已实现能力

- 导入单个或多个 .proto，或导入目录并保留相对 import 路径；支持新增和编辑文件。
- 从导入 Schema 中列出消息类型；标准 google/protobuf 定义离线可用。
- 使用标准 Protobuf 库解析嵌套消息、repeated、map、enum、oneof、bytes 和 Any。
- 自动识别独立 JDK 序列化 byte[]，也可明确选择原始 Protobuf 或强制 JDK 包装。
- 64 位整数输出为字符串，bytes 输出为 Base64；可选择输出普通字段默认值。
- Redis `redis/codec/decode` 接入；原生后端无需另建 Redis 连接，无需接收数据库密码。
- 独立工作台支持 Hex、Base64、JSON 字节数组、有符号十进制字节列表和二进制文件。
- 中英文、明暗主题和窄窗口布局；待解码载荷仅在内存中处理。

## 在 DBX 中安装使用

1. 要试用候选版本，请从 [GitHub Releases](https://github.com/Q28/dbx-redis-protobuf/releases) 下载 `io.github.q28.redis-protobuf-0.1.0-windows-x64.dbxp`，在 DBX 插件中心设置中允许安装未签名开发包，再导入该文件。
2. 从插件入口打开“Protobuf 解码配置”。
3. 导入自己的 Schema。多层 import 建议使用“导入目录”，相对路径必须与 import 语句一致。
4. 点击“解析消息类型”，选择消息类型和包装模式，再点击“保存并启用”。
5. 打开已有 Redis 连接的值详情，在 Decode → Plugin 中选择 `Protobuf (active schema)`。
6. 修改配置后，在原值详情中重新选择解码器，确保使用新配置。

Manifest 声明 DBX >=0.6.55；还需要宿主实际提供 Redis Plugin Decode 视图。旧版 DBX 即使可以安装插件，也可能没有该入口。插件使用 DBX 提供的原始字节；截断的预览不会交给解码器。

**首版为一个共享生效配置**：所有 Redis Protobuf 视图使用同一消息类型。Key 不参与自动猜测。工作台未保存的内容只影响试解码，保存才替换生效配置。Redis 详情不提供回写功能。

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

相同数据的 Base64 为 `CAESA0FkYQ==`。JSON 数组模式可以输入 `[8,1,18,3,65,100,97]`；也接受 `{"$class":"[B","$values":[...]}` 形式的字节表示，它只是字节数组输入，不代表完整 Java 对象解码。

## 构建与开发

运行已打包插件无需安装 Node.js、Go、Java 或 protoc。开发需要 Node.js 22+ 和 Go 1.24+。CLI 和浏览器测试依赖固定在 package-lock.json；不要使用全局 CLI 0.1.9 打包此插件，它不识别 capabilities。

在本目录执行：

```powershell
npm ci
npm run setup:go
npm test
npm run build
npm run test:ui
npm run package
```

`setup:go` 面向 Windows x64，将经 SHA-256 校验的 Go 1.27.4 解压到本项目 .tools，不修改系统 PATH。已安装 Go 的其他平台可略过此步。测试与构建优先使用本地 .tools/go，否则使用 PATH 中的 Go。

UI 测试在 Windows 优先使用已安装的 Microsoft Edge；没有浏览器时使用 Playwright Chromium，先执行：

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

- Schema 文件集最多 32 个，路径与源码合计最多 512 KiB。
- Redis 原始值、手动试解码的二进制输入和输出 JSON 各自最多 2 MiB。
- Protobuf 消息解码递归深度上限 64；最多同时执行两个编译或解码请求。
- Schema import 仅从导入的虚拟文件集和内置标准定义读取，不访问外部文件或网络。
- 仅将 Schema、消息类型和显示选项保存到 `DBX_PLUGIN_DATA_DIR/active-profile.json`。
- 宿主未提供数据目录时，使用系统用户配置目录下的 `dbx-redis-protobuf`；通过 npm run dev 启动时使用 .tools/dev-data。
- 不保存待解码载荷，不写 Redis，不上报遥测。
- JDK 支持仅限独立序列化 byte[]；不支持任意 Java 对象、对象引用流、RDB DUMP 包装、压缩或加密格式。
- 按标准 Protobuf 语义处理重复 singular 字段和未知字段；未知字段不进入 JSON。
- 没有 Schema 无法可靠恢复字段名和语义；错误 Schema 仍可能解析成功。
- 当前依赖支持的 proto2/proto3 行为以测试为准，暂不承诺全部 Editions 和自定义选项扩展格式。

配置损坏时保留原文件并显示错误；重新导入正确 Schema 并保存即可恢复。保存失败不会替换内存中的生效配置。

## 验证

`npm test` 包含 Go 单元测试、静态检查和输入编码测试；`npm run test:ui` 通过浏览器操作真实 UI，并通过 JSON-RPC 调用真实 Go Sidecar，验证导入、保存、解码、Redis 协议返回、失败清理和重载。

测试报告和验证边界见 [VALIDATION.md](VALIDATION.md)。测试截图位于 test-results，不参与发布。

## 官方商店发布前

1. 确定稳定插件 ID 和 publisher，同步 manifest.json、backend/main.go 及 workbench contribution ID。
2. 将 source 和 homepage 指向公开源码仓库，在商店候选信息中填写许可证 `Apache-2.0`。
3. 在目标 DBX 版本安装最终候选包，使用测试 Redis 验证 String 及需要支持的集合成员详情。
4. 运行 `npm run release:check`、测试和打包，递增版本后发布源码 Tag。
5. 向插件自己的 GitHub Release 上传未签名 .dbxp、.artifact.json 和汇总 release-candidates.json。
6. 按 dbx-store 的贡献指南提交候选信息，等待维护者审核和仓库签名。

[发布工作流](.github/workflows/plugin-release.yml)目前仅构建 Windows x64，调用的 DBX 复用工作流已固定到 `plugin-cli-v0.1.10` 对应的完整提交 SHA。扩展平台时需增加原生 runner 和对应安装验证。

源文件 `manifest.json` 在 `entrypoints.backend` 中显式声明了 `protocol_versions: [1]` 和 `transport: "stdio-jsonl"`。[DBX CLI 0.1.10 打包时](https://github.com/t8y2/dbx/blob/333a92a09d5b3f17d3fc8447541b7147b6030de2/plugins/sdk/cli/src/lib.rs#L1013-L1022)会省略这两个默认值。[DBX 宿主](https://github.com/t8y2/dbx/blob/333a92a09d5b3f17d3fc8447541b7147b6030de2/crates/dbx-plugin-runtime/src/plugins/manifest.rs#L171-L200)读取包内清单时会使用相同的默认值。

## 目录

- `backend/`：原生解码、Schema 编译、配置持久化和 JSON-RPC。
- `ui/`：可直接打包的工作台静态资源。
- `scripts/`：构建、运行、工具链准备和发布检查。
- `third_party/dbx-plugin-sdk/`：保留许可文本的 DBX SDK。
- `assets/licenses/`：安装包运行依赖的许可文本。
- `tests/`：输入编码及 UI 与真实 Sidecar 的集成测试。
- `.tools/`、`.dbx-dev/`、`bin/`、`dist/`：本机产物，已忽略。

插件源码采用 [Apache License 2.0](LICENSE)。依赖组件的许可证见[第三方声明](THIRD_PARTY_NOTICES.md)。

[DBX Redis 解码接口](https://github.com/t8y2/dbx/blob/main/plugins/README.md#redis-value-codec-capability) · [官方商店贡献指南](https://github.com/t8y2/dbx-store/blob/main/CONTRIBUTING.md)
