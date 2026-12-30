// 保留统一的 npm 测试入口。每组也可用 node --test tests/ui/<名称>.test.cjs 单独执行。
require('./ui/layout.test.cjs');
require('./ui/decode.test.cjs');
require('./ui/schema.test.cjs');
require('./ui/profiles.test.cjs');
require('./ui/transfer.test.cjs');
require('./ui/viewer.test.cjs');
require('./ui/conflict.test.cjs');
