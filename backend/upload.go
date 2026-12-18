package main

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"sync"
	"time"
)

const chunkBytes = 1024 * 1024

type decodeChunk struct {
	UploadID  string `json:"uploadId"`
	Offset    int    `json:"offset"`
	Total     int    `json:"total"`
	RawBase64 string `json:"rawBase64"`
}

type decodeUpload struct {
	data  []byte
	total int
	timer *time.Timer
}

type decodeUploads struct {
	mu      sync.Mutex
	pending map[string]*decodeUpload
}

func (u *decodeUploads) add(chunk decodeChunk) (string, error) {
	// 1. 每块独立校验 Base64，只有末块允许短于 1 MiB。
	if chunk.Total > maxPayload {
		return "", errors.New("PAYLOAD_LIMIT: input exceeds 2 MiB")
	}
	if chunk.Offset < 0 || chunk.Offset >= chunk.Total || (chunk.Offset == 0) != (chunk.UploadID == "") {
		return "", errors.New("UPLOAD: invalid chunk offset")
	}
	size := min(chunkBytes, chunk.Total-chunk.Offset)
	if len(chunk.RawBase64) != base64.StdEncoding.EncodedLen(size) {
		return "", errors.New("UPLOAD: invalid encoded chunk size")
	}
	data, err := decodeBase64(chunk.RawBase64)
	if err != nil {
		return "", err
	}
	if len(data) != size {
		return "", errors.New("UPLOAD: invalid chunk size")
	}

	// 2. 不同工作台独立传输，最多暂存两份输入。关闭页面或中途断开时自动释放。
	u.mu.Lock()
	defer u.mu.Unlock()
	id := chunk.UploadID
	if id == "" {
		if len(u.pending) >= 2 {
			return "", errors.New("BUSY: too many pending uploads, retry shortly")
		}
		if u.pending == nil {
			u.pending = make(map[string]*decodeUpload)
		}
		id = rand.Text()
		upload := &decodeUpload{total: chunk.Total, data: make([]byte, 0, chunk.Total)}
		upload.timer = time.AfterFunc(30*time.Second, func() { u.remove(id) })
		u.pending[id] = upload
	}
	upload := u.pending[id]
	if upload == nil || upload.total != chunk.Total || len(upload.data) != chunk.Offset {
		return "", errors.New("UPLOAD: expired or out-of-order chunk, retry decoding")
	}
	upload.data = append(upload.data, data...)
	return id, nil
}

// 取出后立即失效，解码、取消和超时共用同一条清理路径。
func (u *decodeUploads) remove(id string) *decodeUpload {
	u.mu.Lock()
	defer u.mu.Unlock()
	upload := u.pending[id]
	if upload != nil {
		delete(u.pending, id)
		upload.timer.Stop()
	}
	return upload
}
