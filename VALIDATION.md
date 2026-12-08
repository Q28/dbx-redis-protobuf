# 验证记录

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

## 尚待验证

- 真实 DBX 桌面版安装、Redis String 和集合成员值详情中的 codec 发现与展示。
- 与用户实际 DBX 版本的兼容性；Manifest 下限声明不是实机兼容报告。
- Linux/macOS 构建和安装，目前发布矩阵仅 Windows x64。
- 本机未执行带竞态检测的 go test -race；已配置 Linux CI 执行，但远程 CI 尚未运行。
- 官方商店审核与签名由 DBX 维护者执行。

开发宿主与浏览器集成测试证明工作台和 stdio 接口可工作，不能替代真实 DBX Redis 视图的最终验收。漏洞扫描结果仅代表本次工具与漏洞数据库的可见结果。
