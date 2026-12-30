//go:build darwin || linux

package main

import (
	"errors"
	"os"
	"syscall"
)

func openProfile(path string) (*os.File, error) {
	return os.Open(path)
}

// 进程退出或描述符关闭时会释放锁，锁文件不能随配置一起替换。
func tryProfileLock(path string) (*os.File, error) {
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	err = syscall.Flock(int(file.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
	if err == nil {
		return file, nil
	}
	file.Close()
	if errors.Is(err, syscall.EWOULDBLOCK) {
		return nil, nil
	}
	return nil, err
}
