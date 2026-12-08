module redis-protobuf-decoder

go 1.24.0

require (
	github.com/bufbuild/protocompile v0.14.1
	github.com/t8y2/dbx/plugins/sdk/go/dbx-plugin-sdk v0.1.0
	google.golang.org/protobuf v1.36.5
)

require golang.org/x/sync v0.8.0 // indirect

replace github.com/t8y2/dbx/plugins/sdk/go/dbx-plugin-sdk => ../third_party/dbx-plugin-sdk
