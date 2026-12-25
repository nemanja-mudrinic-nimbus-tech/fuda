package main

import "syscall"

const mountReadOnly = 0x1 // MNT_RDONLY

func onReadOnlyVolume(path string) bool {
	var volume syscall.Statfs_t

	return syscall.Statfs(path, &volume) == nil && volume.Flags&mountReadOnly != 0
}
