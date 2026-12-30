package main

import (
	"errors"
	"os"
	"syscall"
)

// 读取旧快照时允许另一个进程原子替换配置文件。
func openProfile(path string) (*os.File, error) {
	return openWindowsFile(path, syscall.GENERIC_READ, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE|syscall.FILE_SHARE_DELETE, syscall.OPEN_EXISTING)
}

// 不共享锁文件句柄。关闭句柄或进程退出时由系统释放，不删除锁文件。
func tryProfileLock(path string) (*os.File, error) {
	const sharingViolation syscall.Errno = 32
	file, err := openWindowsFile(path, syscall.GENERIC_READ|syscall.GENERIC_WRITE, 0, syscall.OPEN_ALWAYS)
	if errors.Is(err, sharingViolation) {
		return nil, nil
	}
	return file, err
}

func openWindowsFile(path string, access, share, mode uint32) (*os.File, error) {
	name, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return nil, err
	}
	handle, err := syscall.CreateFile(name, access, share, nil, mode, syscall.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return nil, err
	}
	return os.NewFile(uintptr(handle), path), nil
}
