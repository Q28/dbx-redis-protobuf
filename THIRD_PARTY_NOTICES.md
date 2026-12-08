# 第三方组件

本项目使用以下组件。版本以 backend/go.mod、backend/go.sum 和 package-lock.json 为准。

| 组件 | 版本 | 来源与许可证 |
| --- | --- | --- |
| DBX Go plugin SDK | 随 CLI 0.1.9 分发的协议 v1 源码 | https://github.com/t8y2/dbx/tree/main/plugins/sdk/go/dbx-plugin-sdk ，Apache-2.0；源码保留于 third_party/dbx-plugin-sdk |
| protocompile | v0.14.1 | https://github.com/bufbuild/protocompile ，Apache-2.0 |
| protobuf-go | v1.36.5 | https://github.com/protocolbuffers/protobuf-go ，BSD-3-Clause |
| golang.org/x/sync | 见 go.mod | https://go.googlesource.com/sync ，BSD-3-Clause |
| DBX Plugin CLI | 0.1.10，仅开发 | https://github.com/t8y2/dbx ，Apache-2.0 |
| Playwright | 1.56.1，仅测试 | https://github.com/microsoft/playwright ，Apache-2.0 |

SDK 的上游许可文本保留在 third_party/dbx-plugin-sdk/LICENSE；原生运行依赖的许可文本随安装包放在 assets/licenses 中。没有改写 SDK 源码。

插件源码采用 [Apache License 2.0](LICENSE)。各第三方组件按上表所列许可证分发。
