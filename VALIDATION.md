# 验证记录

## 2026-12-30 · v0.3.0 六项修复后的原生构建验证

`dev` 提交 [`fff4f18`](https://github.com/Q28/dbx-redis-protobuf/commit/fff4f185b62237db4b2df4c362a532e212ca1460) 的 [GitHub Actions 检查](https://github.com/Q28/dbx-redis-protobuf/actions/runs/52705229375) 最终通过 7/7 项。基础检查包括 Go 竞态检测和工作台 UI 测试。Windows、macOS 和 Linux 的 x64、ARM64 六个目标均通过原生测试、打包、包内后端初始化与 Redis 解码验证。首轮两项 macOS 任务因托管运行器失联或未分配而中断，使用同一提交重跑后通过。

## 2026-12-30 · v0.3.0 六项修复后的本地回归

本轮在 `dev` 工作区执行。六项修复提交后的原生构建结果见上节。

- **自动化**。格式、版本和六平台矩阵检查通过。Windows x64 的 Go 测试、竞态检测、`go vet`、构建、8/8 项输入测试和 21/21 项工作台测试通过。覆盖两个独立后端共用目录、过期保存、损坏文件恢复、旧版单配置另存、六种窗口尺寸下的错误定位，以及中英文配置差异预览。
- **大结果**。Windows x64 三种构建分别通过工作台和 Redis 解码接口验证。60 万和 75 万个零值均成功，105 万个零值均返回 `OUTPUT_LIMIT`。紧凑 JSON 正好 2 MiB 与多 1 字节的边界测试通过。Edge 在同一行的 145 万处匹配之间首尾循环时，高亮均在可视区域内。
- **桌面端双窗口与本机 Redis**。使用隔离的 Windows DBX `0.6.86-beta.20261229.1` 和开发包。一个窗口启用新配置后，另一窗口拦截过期保存并可将草稿另存为副本。Redis DB 15 中同一临时值 `28 2A` 在详情页先用 `lab.Other` 得到 `{"count":42}`，切换到 `lab.Frame` 并重新选择解码器后得到 `{"id":"42"}`。核对原始值无变化，测试键到期后确认不存在。
- **十个工作台页面**。在同一 Edge 浏览器上下文中同时打开十页，共用真实 Go 后端。全部独立解码、搜索和编辑。首个页面保存后，其余九页均拦截过期保存并成功另存，最终保留十套配置，生效项仍为 `Default`。
- **平台覆盖**。Windows、macOS、Linux 的 x64 和 ARM64 均通过后端编译、测试程序编译和 `go vet`。Linux x64 与 ARM64 测试程序在断网容器中通过，ARM64 使用模拟执行。Windows x64 本地未签名包通过大小、SHA-256、19 个包内文件和界面源码一致性检查。未执行六平台原生发布流水线。

桌面联调后补充了旧版 `active-profile.json` 损坏时窗口恢复焦点的处理。该分支通过自动化测试，并重跑了全量工作台与十页回归，未再次安装到桌面端。

## 2026-12-30 · dev 分支工作台与平台适配

- 格式、版本、Go 测试、8 项输入测试和 17 项工作台测试通过。覆盖依赖缺失时定位到 `order.proto:1:36`、含 Tab 和多字节字符的行列定位、保留其他文件的修改、同一行多处匹配、取消导入、重名预览及启用确认。
- 使用本机 Edge 和 Go 后端，搜索含 1,450,000 个连续 `X` 的字段。计数为 1,450,000 处、1 行，Shift + Enter 可从首处跳至最后一处。
- Windows、macOS、Linux 的 x64 和 ARM64 六个目标均通过后端及测试程序编译和 `go vet`。Windows x64 开发包通过大小、SHA-256 和界面文件校验。
- 在本机 x64 Docker 的断网容器中运行 Linux x64 与 ARM64 测试程序，分别通过初始化和 `redis/codec/decode` 解析 `08 2A`，均得到 `{"id":"42"}`。ARM64 使用模拟执行，未连接实际 Redis 服务。

### v0.3.0 六平台原生构建与解码验证

`dev` 提交 [`13e2175`](https://github.com/Q28/dbx-redis-protobuf/commit/13e2175d99597503e54ace2458a8059e16b099bb) 的 [GitHub Actions 检查](https://github.com/Q28/dbx-redis-protobuf/actions/runs/52686733378) 全部通过（7/7）。[基础检查](https://github.com/Q28/dbx-redis-protobuf/actions/runs/52686733378/job/163053537303)覆盖格式、版本、Go 测试与竞态检测、输入编码测试、后端构建和工作台 UI 测试。

| 平台 | GitHub Actions 运行环境 | 测试 | 原生打包 | 包校验与解码 |
| --- | --- | --- | --- | --- |
| [Windows x64](https://github.com/Q28/dbx-redis-protobuf/actions/runs/52686733378/job/163054371910) | `windows-2022` | 通过 | 通过 | 通过 |
| [Windows ARM64](https://github.com/Q28/dbx-redis-protobuf/actions/runs/52686733378/job/163054371906) | `windows-11-arm` | 通过 | 通过 | 通过 |
| [macOS Apple Silicon](https://github.com/Q28/dbx-redis-protobuf/actions/runs/52686733378/job/163054372005) | `macos-26` | 通过 | 通过 | 通过 |
| [macOS Intel x64](https://github.com/Q28/dbx-redis-protobuf/actions/runs/52686733378/job/163054371977) | `macos-26-intel` | 通过 | 通过 | 通过 |
| [Linux x64](https://github.com/Q28/dbx-redis-protobuf/actions/runs/52686733378/job/163054372146) | `ubuntu-24.04` | 通过 | 通过 | 通过 |
| [Linux ARM64](https://github.com/Q28/dbx-redis-protobuf/actions/runs/52686733378/job/163054371953) | `ubuntu-24.04-arm` | 通过 | 通过 | 通过 |

六个平台均执行了 `npm test`、`npm run package` 和 `npm run release:check -- --artifact --smoke`。[校验脚本](scripts/check-release.mjs)核对包内后端的构建提交、操作系统和架构，再用隔离配置启动后端。各平台均通过 `plugin/initialize`，并通过 `redis/codec/decode` 将 `08 2A` 解码为 `{"id":"42"}`。

本轮 CI 未在 DBX 桌面端安装插件，也未连接实际 Redis 服务。各平台的桌面安装与 Redis 值详情联调仍需单独验证。

## 2026-12-30 · v0.2.1 三平台构建检查

- Windows x64 使用 Go 1.27.4 和 DBX CLI 0.1.10。在独立的干净源码副本中构建未签名包，核对包内清单、UI、摘要、构建提交和架构。连续 4 次从包中提取并启动后端，通过初始化和 `redis/codec/decode` 将 `08 2A` 解码为 `{"id":"42"}`，使用临时配置，未连接 Redis 服务。
- 在 Windows 上分别使用仓库中的 SDK 和 CLI 随附的 SDK，交叉编译 `darwin/arm64` 和 `darwin/amd64` 后端及测试程序，两个目标均通过 `go vet`。核对了 Mach-O 文件头和 Go 构建信息。以 Windows 宿主校验两个 macOS 目标时均按预期拒绝。
- 格式检查、Windows Go 测试、8 项输入测试和 15 项工作台测试通过。新增的浏览器用例模拟 Mac 平台，验证 ⌘ 提示、⌘ + Enter 试解码和 ⌘ + F 搜索。
- [GitHub Actions 三平台检查](https://github.com/Q28/dbx-redis-protobuf/actions/runs/52671346668)通过。Windows x64、macOS Apple Silicon 和 macOS Intel x64 均在对应架构的原生环境中完成测试、打包、包内后端初始化和 Redis 解码验证。macOS 桌面版 DBX 安装与 Redis 详情联调仍待实机验证。

## 2026-12-30 · v0.2.1 重构后验收

### 自动化与异常恢复

- Windows x64 构建、格式、版本一致性、`go vet` 和 `go test -race -count=1 ./...` 通过。常规 Go 用例 19 项通过，输入编码 8 项通过，工作台集成用例 14 项通过。工作台用例分为 7 组，各自使用独立的插件进程与临时目录。
- 在隔离的 Edge 测试宿主中同时执行两次大载荷解码，首次读取配置收到真实后端的 `BUSY`。等待两个请求成功后新增模板，保存仍禁用。点击重新加载后保留草稿，允许保存，重新读取确认配置名称和消息类型一致。自动化用例另行模拟连续两次失败、重名、重试后冲突和无草稿恢复。
- 超过 32 个文件、UTF-8 路径和源码合计超出 512 KiB 的输入在工作台拒绝。包含 2,200,000 字节源码的配置得到 Schema 限制提示，未发送检查请求。四种编码下空字符串及纯空白均解析为零字节。
- 本机另有未纳入仓库的可选测试，固定断言 10 个输出字段。使用实际 14 字段 Schema 时，该断言失败。保留原测试，对只包含前 10 个字段的临时兼容样本运行通过。再将相同的 JDK 包装载荷分别交给工作台和 Redis 解码 RPC，两条路径均正确返回 10 和 14 个字段，精确保留 64 位整数与有符号负数。

### 双窗口与独立场景

- 北京时间 11:11:03 至 11:11:09，10 个独立无头 Edge 进程和 10 个真实 Go 后端完成全部场景，无页面脚本异常，留存 24 张截图。覆盖首次使用、多文件、配置维护与交接、编码转换、Java 包装、JSON 复制搜索、大输入、窄屏英文和并行编辑。此组使用测试宿主，通过 RPC 调用 Redis 解码器。
- 11:11 至 11:15，使用本机 DBX 0.6.86-beta.20261229.1 的两个桌面窗口和 localhost Redis DB15。隔离实例加载 `dev.local.redis-protobuf` 开发包，SHA-256 为 `e2377183ad05e66289671af38fcbdff3b6602f7ce8951a63b9d1cdf662f484db`。包内 19 项校验通过，UI 与工作区一致。
- A 保存 `lab.Other`，B 保留 `lab.Frame` 草稿且保存被禁用。另存副本后，Redis 详情对同一个 7 字节 String 显示 `seq=1`、`label=Ada`。B 启用副本，A 的两个保存入口均禁用。A 重新载入，重新选择解码器后得到 `{"id":"1","marker":"","name":"Ada"}`。桌面工作台 JSON 字节数组留空时显示解码成功、0 字节输入。
- 测试键使用 NX 和 180 秒有效期。过期后核实 `EXISTS` 和 DB15 的 `DBSIZE` 均为 0。已退出隔离实例，移除临时 DBX 数据及 WebView 缓存。

## 2026-12-30 · v0.2.1 本地回归

- Windows x64 本地构建、格式检查、版本一致性检查、Go 测试、`go vet`、`go test -race` 和 8 项输入测试通过。未设置 `CLIENT_SESSION_PROTO`，可选的本机私有 Schema 测试跳过。
- 在 Edge 中使用测试宿主和真实 Go 后端运行工作台集成测试。包含 1,450,000 个 `&` 的字符串经 SDK 转义后超限，工作台和 Redis RPC 均收到 `RESPONSE_LIMIT`。同一进程随后完整返回等长的普通字符串。
- 十进制列表拒绝逗号空项，保留空白、换行和中英文逗号分隔。切换输入编码、转换内容、读取二进制后，示例均与当前编码一致。
- 验证了配置名称中的控制字符、首尾空白和 80 个 Unicode 码点的边界。嵌套未知字段覆盖普通子消息、列表、map、oneof 与 Any，Redis 仍能展示已识别的父消息。
- 使用本地后端通过工作台解码 RPC 重放 6 套配置的 30 份模拟样本，15 份正常结果、5 份警告和 10 份预期错误全部吻合。

### 多窗口和本机 Redis 复测

2026-12-30 10:44–10:54（北京时间），使用本机 DBX 0.6.86-beta.20261229.1、隔离数据目录和 localhost Redis 的 DB15。开发包使用 `dev.local.redis-protobuf`，仅为测试调整清单身份、入口名称和后端插件 ID。最终 Windows x64 开发包 SHA-256 为 `1a5e17df8d1618690b803d42724eebb3ec1716134a310396858a2022ce9333b4`，包内 14 项校验通过，UI 文件与工作区一致。

1. 在 DBX 通过「在新窗口打开」分出第二个配置工作台。两窗载入 `Default / lab.Frame`，B 编辑默认值选项，A 将消息类型改为 `lab.Other` 并保存。切回 B 后，保存被禁用，草稿和试解码类型保留。复制为新草稿后仅保存，生效项仍为 `Default / lab.Other`。
2. A 留有未保存修改时，B 显式启用 `Default 副本 / lab.Frame`。切回 A 时「保存」和「保存并启用」均被禁用。确认重新载入后，A 编辑 `Default / lab.Other`，Redis 仍使用副本。两轮桌面测试均通过。
3. 使用带 NX 和过期时间的临时 String，原始字节为 `08 01 12 03 41 64 61`。首轮在 Redis 详情观察到仅保存副本后仍显示 `seq`、`label`，显式启用后重新选择插件得到 `{"id":"1","marker":"","name":"Ada"}`。最终包再次验证切换后的详情结果与落盘配置一致。
4. 在桌面工作台筛选 Other 时仍提示当前使用 Frame，按提示可用 Enter 切换。混合未知字段同时提示两层，非法 Base64 显示中文修正说明及错误码。
5. 两轮分别核对临时键过期后 `EXISTS` 为 0，DB15 的 `DBSIZE` 恢复为 0。已关闭测试窗口，移除临时 DBX 数据目录和 WebView 缓存，保留原 DBX 实例及已安装插件。

### 自动化回归

- Go 测试验证同一基线的两个并发写请求只有一个成功。过期写入、启用和删除被拒绝，重启后生效配置未回退。旧调用方不提供基线时维持原接口行为。保护范围为共享同一个插件后端的工作台。
- 双页面集成测试覆盖未收到焦点通知时的保存冲突、草稿另存和重新载入。配置导入分别验证语法、版本、必填字段、文件大小及消息类型错误。
- 10 个独立无头 Edge 窗口使用测试宿主和真实 Go 后端，最终 10/10 完成，无页面脚本异常。覆盖首次上手、多文件、配置维护和交接、编码转换、JDK 包装、JSON 操作、2 MiB 输入、英文窄屏和共享后端编辑。这里的 Redis 解码通过插件 RPC 验证。
- 新建模板四种输入示例都解出 `Hi`。360 × 520 英文草稿下操作按钮同排，JSON 正文起点约为 y=444，首行和字段直接可见。390 × 640 下再次解码可见正文。

## 2026-12-18 · v0.2.0 Windows x64 候选包

在独立的 DBX 数据目录中安装本地未签名包，使用正式插件 ID `io.github.q28.redis-protobuf`。桌面版本为 DBX 0.6.83-beta.20261216.1。测试 Redis 8.8.0 运行于本机临时 Docker 容器，仅使用模拟数据。

### 桌面 Redis 验收

1. 用旧版单配置文件 `active-profile.json` 加载测试类型 `lab.load.Frame`，载荷包装设为自动识别。
2. 在 String 键详情和 Set 成员的「查看完整内容」弹窗中，分别选择「插件」和 `Redis Protobuf Decoder · Protobuf (active schema)`。
3. 两处均展示了 JSON。String 的 `label` 为 `DBX-STRING-020`，Set 成员的 `label` 为 `DBX-SET-020`，与写入的两份不同样本一致。

本次桌面验收基线为干净提交 `6fde4040903238166192f6704d05f96e40aa6a33`，包大小为 5,977,158 字节。DBX 安装记录与本地包的 SHA-256 均为 `66b6e567f5deebaeccae1802a271b16f6fb75668e482765134a93d1ffa3c2cc9`。后续提交重新打包时应按新提交核验摘要。

### 回归检查

| 检查 | 结果 |
| --- | --- |
| 格式、Go 单元测试、go vet、go test -race | 通过。使用 Go 1.27.4，Windows 竞态检测使用 LLVM-MinGW |
| Any 嵌套 | 工作台与 Redis RPC 均通过原始和 JDK 包装样本。64 层可解码，65 层和缺少 proto2 必填字段的内嵌消息被拒绝 |
| 输入与工作台 | 7 项输入测试及浏览器与真实后端集成测试通过，覆盖大 JSON 紧凑复制、超限拒绝、空字符串提示及读文件失败后的旧输入确认 |
| DBX CLI 0.1.10 开发宿主 | 使用已安装候选包的副本，在 Edge 中运行 6 套配置、30 份二进制样本。正常结果、警告及预期错误均符合预期，包含恰好 2 MiB 的输入 |
| 发布前检查 | 已核对版本、源码地址、包内清单、界面、摘要及后端构建来源。模拟不一致的版本、标签、触发提交和未提交改动均被拒绝 |

桌面实测范围限于上述 DBX 版本和两种 Redis 详情。其他集合类型、其他操作系统、正式 Release 上传与商店签名未在本次验证中执行。

## 2026-12-08 · v0.1.0 历史记录

版本为 0.1.0。2026-12-08 使用发布身份 `io.github.q28.redis-protobuf` 通过 Go 测试、go vet、5 项字节输入测试及 1 项工作台与原生后端集成测试。Windows x64 候选包包含根目录 LICENSE，发布身份检查通过。

## 2026-11-11 开发版验证记录

| 检查 | 结果 |
| --- | --- |
| Go 单元测试 | 9 个通过，其中 1 个使用发布源码以外的本地 Schema |
| 输入编码测试 | 5 个通过，覆盖多输入编码、歧义数字、非法值、空消息和容量限制 |
| UI 与真实 Sidecar 集成 | 1 个通过，覆盖导入、Schema 检查、保存、试解码、Redis codec RPC、失败清理、重载和英文界面 |
| go vet | 通过 |
| npm 依赖审计 | 0 个已报告漏洞 |
| govulncheck v1.1.4 | No vulnerabilities found |
| DBX CLI 0.1.10 开发宿主 | 后端初始化成功，真实 sandbox 内调用 protobuf/schema/inspect 和 protobuf/decode 得到预期 JSON |
| 明暗与窄窗口 | 已生成并人工检查截图，无横向页面溢出 |
| Windows x64 候选包 | 构建成功；解包检查无工具链、测试数据或本地配置 |
| 包内程序 | 以打包的 Manifest 路径启动，plugin/initialize 的 ID 与版本匹配 |
| Artifact | SHA-256 与大小均与最终 .dbxp 一致 |

测试工具链：Node.js 24.16.0、Go 1.27.4、DBX Plugin CLI 0.1.10、Playwright 1.56.1，浏览器使用本机 Microsoft Edge 无头模式。

原生解码验证包括 int64 精度、sint64 负数、UTF-8、默认值、多文件 import、map、repeated、enum、oneof、Any、bytes、proto2 required、未知字段、重复 singular 字段、空消息、损坏载荷、JDK byte[]、非标准 Base64、路径和大小限制、持久化及并发保存/解码。

## 2026-11-11 本地开发包记录

- 文件：dist/dev.local.redis-protobuf-0.1.0-windows-x64.dbxp
- SHA-256：f7557475b2ae26a1bef5e2f1bbd4a9da3208df1d2d8e4bc4615fee53111c1f0b
- 大小：5830119 字节
- 状态：未签名；使用本地开发身份 dev.local.redis-protobuf。
- 入口：bin/windows-x64/dbx-plugin-redis-protobuf.exe。

### 旧版验证时尚未覆盖的项目

- 真实 DBX 桌面版安装、Redis String 和集合成员值详情中的 codec 发现与展示。
- 与用户实际 DBX 版本的兼容性；Manifest 下限声明不是实机兼容报告。
- Linux/macOS 构建和安装，目前发布矩阵仅 Windows x64。
- 旧版记录仅包含 Linux CI 的竞态检测配置，未记录本地或远程竞态检测结果。
- 官方商店审核与签名由 DBX 维护者执行。

开发宿主与浏览器集成测试证明工作台和 stdio 接口可工作，不能替代真实 DBX Redis 视图的最终验收。漏洞扫描结果仅代表本次工具与漏洞数据库的可见结果。
